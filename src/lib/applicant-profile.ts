import { queryOne, execute } from "@/lib/db";
import {
  ApplicantFormData,
  allRequiredFilled,
  mergeFormData,
  normaliseEmail,
  normaliseNi,
} from "@/lib/applicant-form";

// The applicant's WhatsApp number is their identity. Everything collected for that
// number lives in one row and survives across conversations, so nothing is re-asked.

export interface ApplicantProfileSnapshot {
  id: string;
  waNumber: string;
  formData: ApplicantFormData;
  formComplete: boolean;
  care360ApplicantId: string | null;
  care360SubmittedAt: Date | null;
  submitInFlightAt: Date | null;
  lastSubmitError: string | null;
}

type ProfileRow = {
  id: string;
  waNumber: string;
  formData: unknown;
  formComplete: boolean;
  care360ApplicantId: string | null;
  care360SubmittedAt: Date | null;
  submitInFlightAt: Date | null;
  lastSubmitError: string | null;
};

function toSnapshot(p: ProfileRow): ApplicantProfileSnapshot {
  return {
    id: p.id,
    waNumber: p.waNumber,
    formData: (p.formData as ApplicantFormData) ?? {},
    formComplete: p.formComplete,
    care360ApplicantId: p.care360ApplicantId,
    care360SubmittedAt: p.care360SubmittedAt,
    submitInFlightAt: p.submitInFlightAt,
    lastSubmitError: p.lastSubmitError,
  };
}

/** A submitted profile is frozen — no further edits from the bot or the inbox. */
export function isLocked(profile: ApplicantProfileSnapshot): boolean {
  return !!profile.care360ApplicantId;
}

export async function getOrCreateProfile(waNumber: string): Promise<ApplicantProfileSnapshot> {
  const existing = await queryOne<ProfileRow>(
    `SELECT "id", "waNumber", "formData", "formComplete", "care360ApplicantId", "care360SubmittedAt", "submitInFlightAt", "lastSubmitError"
     FROM "ApplicantProfile" WHERE "waNumber" = $1`,
    [waNumber]
  );
  if (existing) return toSnapshot(existing);

  // Seed the mobile number from the verified WhatsApp sender so the bot only has
  // to confirm it rather than ask for it cold.
  const display = waNumber.startsWith("+") ? waNumber : `+${waNumber}`;
  const created = await queryOne<ProfileRow>(
    `INSERT INTO "ApplicantProfile" ("waNumber", "formData", "formComplete")
     VALUES ($1, $2::jsonb, FALSE)
     ON CONFLICT ("waNumber") DO UPDATE SET "waNumber" = EXCLUDED."waNumber"
     RETURNING "id", "waNumber", "formData", "formComplete", "care360ApplicantId", "care360SubmittedAt", "submitInFlightAt", "lastSubmitError"`,
    [waNumber, JSON.stringify({ carerMobileNumber: display })]
  );
  if (!created) throw new Error("Failed to create applicant profile");
  return toSnapshot(created);
}

export async function getProfile(waNumber: string): Promise<ApplicantProfileSnapshot | null> {
  const p = await queryOne<ProfileRow>(
    `SELECT "id", "waNumber", "formData", "formComplete", "care360ApplicantId", "care360SubmittedAt", "submitInFlightAt", "lastSubmitError"
     FROM "ApplicantProfile" WHERE "waNumber" = $1`,
    [waNumber]
  );
  return p ? toSnapshot(p) : null;
}

/**
 * Merge extracted updates into the stored form. `formComplete` is decided here,
 * from the data itself — never from the model's own claim.
 */
/**
 * Remove fields from a profile so the bot asks for them again — used when a stored
 * value turns out to be invalid (our check or Care360's). No-op once submitted.
 */
export async function clearProfileFields(
  waNumber: string,
  fields: string[]
): Promise<ApplicantProfileSnapshot> {
  const profile = await getOrCreateProfile(waNumber);
  if (isLocked(profile) || fields.length === 0) return profile;

  const remaining = { ...profile.formData } as Record<string, unknown>;
  for (const f of fields) delete remaining[f];

  const updated = await queryOne<ProfileRow>(
    `UPDATE "ApplicantProfile"
     SET "formData" = $2::jsonb,
         "formComplete" = $3,
         "niNumberNorm" = CASE WHEN $4 THEN NULL ELSE "niNumberNorm" END,
         "emailNorm" = CASE WHEN $5 THEN NULL ELSE "emailNorm" END
     WHERE "waNumber" = $1
     RETURNING "id", "waNumber", "formData", "formComplete", "care360ApplicantId", "care360SubmittedAt", "submitInFlightAt", "lastSubmitError"`,
    [
      waNumber,
      JSON.stringify(remaining),
      allRequiredFilled(remaining as ApplicantFormData),
      fields.includes("niNumber"),
      fields.includes("carerEmail"),
    ]
  );

  if (!updated) throw new Error("Failed to update applicant profile");
  return toSnapshot(updated);
}

export async function mergeProfileUpdates(
  waNumber: string,
  updates: Partial<ApplicantFormData> | undefined | null
): Promise<ApplicantProfileSnapshot> {
  const profile = await getOrCreateProfile(waNumber);
  if (isLocked(profile)) return profile;

  const merged = mergeFormData(profile.formData, updates);

  const updated = await queryOne<ProfileRow>(
    `UPDATE "ApplicantProfile"
     SET "formData" = $2::jsonb,
         "formComplete" = $3,
         "niNumberNorm" = $4,
         "emailNorm" = $5
     WHERE "waNumber" = $1
     RETURNING "id", "waNumber", "formData", "formComplete", "care360ApplicantId", "care360SubmittedAt", "submitInFlightAt", "lastSubmitError"`,
    [
      waNumber,
      JSON.stringify(merged),
      allRequiredFilled(merged),
      merged.niNumber ? normaliseNi(merged.niNumber) : null,
      merged.carerEmail ? normaliseEmail(merged.carerEmail) : null,
    ]
  );

  if (!updated) throw new Error("Failed to update applicant profile");
  return toSnapshot(updated);
}

export interface DuplicateHit {
  field: "niNumber" | "carerEmail";
  waNumber: string;
}

/**
 * Care360 rejects duplicate NI numbers and emails. Catching it locally first
 * means the applicant gets a clear answer instead of a raw backend error, and we
 * never burn a submission on a request we know will fail.
 */
export async function findLocalDuplicate(
  waNumber: string,
  formData: ApplicantFormData
): Promise<DuplicateHit | null> {
  const ni = formData.niNumber ? normaliseNi(formData.niNumber) : null;
  const email = formData.carerEmail ? normaliseEmail(formData.carerEmail) : null;
  if (!ni && !email) return null;

  const conditions: string[] = [];
  const params: unknown[] = [waNumber];
  if (ni) {
    params.push(ni);
    conditions.push(`"niNumberNorm" = $${params.length}`);
  }
  if (email) {
    params.push(email);
    conditions.push(`"emailNorm" = $${params.length}`);
  }

  const clash = await queryOne<{
    waNumber: string;
    niNumberNorm: string | null;
    emailNorm: string | null;
  }>(
    `SELECT "waNumber", "niNumberNorm", "emailNorm"
     FROM "ApplicantProfile"
     WHERE "waNumber" <> $1
       AND "care360ApplicantId" IS NOT NULL
       AND (${conditions.join(" OR ")})
     LIMIT 1`,
    params
  );

  if (!clash) return null;
  if (ni && clash.niNumberNorm === ni) return { field: "niNumber", waNumber: clash.waNumber };
  return { field: "carerEmail", waNumber: clash.waNumber };
}

const IN_FLIGHT_TIMEOUT_MS = 2 * 60 * 1000;

/**
 * Claim the right to submit this profile. Returns false when another submission
 * is already running or has already succeeded — this is what stops a double-tap
 * or a duplicate webhook from creating two applicants.
 */
export async function claimSubmitLock(waNumber: string): Promise<boolean> {
  const staleBefore = new Date(Date.now() - IN_FLIGHT_TIMEOUT_MS);
  const count = await execute(
    `UPDATE "ApplicantProfile"
     SET "submitInFlightAt" = NOW()
     WHERE "waNumber" = $1
       AND "care360ApplicantId" IS NULL
       AND ("submitInFlightAt" IS NULL OR "submitInFlightAt" < $2)`,
    [waNumber, staleBefore]
  );
  return count === 1;
}

export async function releaseSubmitLock(waNumber: string, error: string | null): Promise<void> {
  await execute(
    `UPDATE "ApplicantProfile"
     SET "submitInFlightAt" = NULL, "lastSubmitError" = $2
     WHERE "waNumber" = $1`,
    [waNumber, error]
  );
}

export async function markSubmitted(
  waNumber: string,
  care360ApplicantId: string
): Promise<ApplicantProfileSnapshot> {
  const updated = await queryOne<ProfileRow>(
    `UPDATE "ApplicantProfile"
     SET "care360ApplicantId" = $2,
         "care360SubmittedAt" = NOW(),
         "submitInFlightAt" = NULL,
         "lastSubmitError" = NULL,
         "formComplete" = TRUE
     WHERE "waNumber" = $1
     RETURNING "id", "waNumber", "formData", "formComplete", "care360ApplicantId", "care360SubmittedAt", "submitInFlightAt", "lastSubmitError"`,
    [waNumber, care360ApplicantId]
  );
  if (!updated) throw new Error("Failed to mark applicant profile submitted");
  return toSnapshot(updated);
}
