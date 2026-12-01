import { query, queryOne, withTransaction } from "@/lib/db";
import { ApplicantFormData, buildApplicantPayload } from "@/lib/applicant-form";

// Care360 / Assisted Lives applicant API.
// Every endpoint we use lives under /non-auth — no token, no login, no session.

// No default on purpose. This value decides where real applications are filed, so a
// missing env var must fail loudly rather than quietly posting live applicants into
// staging — a mistake nobody would notice until the records were asked for.
function getBaseUrl(): string {
  const url = process.env.CARE360_API_URL;
  if (!url) {
    throw new Error(
      "CARE360_API_URL is not set. Set it to the Care360 base URL (staging or production) before submitting applications."
    );
  }
  return url.replace(/\/$/, "");
}

interface Care360Envelope<T> {
  data: T;
  errors?: unknown[];
  message?: string;
  status: boolean;
  error_code?: number;
}

async function getJson<T>(path: string): Promise<Care360Envelope<T>> {
  const res = await fetch(`${getBaseUrl()}${path}`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Care360 GET ${path} failed: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as Care360Envelope<T>;
}

// ---------------------------------------------------------------------------
// Reference data
// ---------------------------------------------------------------------------

export type LookupType = "nationality" | "ethnicity" | "religion";

interface BranchRecord {
  branchID: string;
  branchName: string;
  branchSlug?: string;
}

interface NamedRecord {
  id: string;
  name: string;
}

const LOOKUP_ENDPOINTS: Record<LookupType, string> = {
  nationality: "/non-auth/get/nationalities",
  ethnicity: "/non-auth/get/ethnicities",
  religion: "/non-auth/get/religions",
};

/**
 * Pull branches + all three dropdowns from Care360 into the local cache.
 * The cache is what the resolver matches against — an ID that is not here is
 * never sent, so a stale cache degrades into "ask the applicant to choose"
 * rather than into a rejected submission.
 */
export async function syncCare360Reference(): Promise<{
  branches: number;
  nationalities: number;
  ethnicities: number;
  religions: number;
}> {
  const [branchRes, nationalityRes, ethnicityRes, religionRes] = await Promise.all([
    getJson<{ records: BranchRecord[] }>("/non-auth/get/branches"),
    getJson<{ records: NamedRecord[] }>(LOOKUP_ENDPOINTS.nationality),
    getJson<{ records: NamedRecord[] }>(LOOKUP_ENDPOINTS.ethnicity),
    getJson<{ records: NamedRecord[] }>(LOOKUP_ENDPOINTS.religion),
  ]);

  // Each table is replaced wholesale rather than upserted row by row: the cache is
  // a pure mirror and nothing holds a foreign key into it. An empty response is
  // skipped so a bad fetch can never wipe a working cache.

  const branches = branchRes.data?.records ?? [];
  if (branches.length > 0) {
    await withTransaction(async (client) => {
      await client.query(`DELETE FROM "Care360Branch"`);
      const branchIds = branches.map((b) => String(b.branchID));
      const names = branches.map((b) => b.branchName);
      const slugs = branches.map((b) => b.branchSlug ?? null);
      await client.query(
        `INSERT INTO "Care360Branch" ("branchId", "name", "slug")
         SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[])`,
        [branchIds, names, slugs]
      );
    });
  }

  const counts = { nationality: 0, ethnicity: 0, religion: 0 };
  const byType: [LookupType, NamedRecord[]][] = [
    ["nationality", nationalityRes.data?.records ?? []],
    ["ethnicity", ethnicityRes.data?.records ?? []],
    ["religion", religionRes.data?.records ?? []],
  ];

  for (const [type, records] of byType) {
    if (records.length === 0) continue;
    counts[type] = records.length;
    await withTransaction(async (client) => {
      await client.query(`DELETE FROM "Care360Lookup" WHERE "type" = $1`, [type]);
      const types = records.map(() => type);
      const refIds = records.map((r) => String(r.id));
      const names = records.map((r) => r.name);
      await client.query(
        `INSERT INTO "Care360Lookup" ("type", "refId", "name")
         SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[])
         ON CONFLICT ("type", "refId") DO UPDATE SET "name" = EXCLUDED."name"`,
        [types, refIds, names]
      );
    });
  }

  return {
    branches: branches.length,
    nationalities: counts.nationality,
    ethnicities: counts.ethnicity,
    religions: counts.religion,
  };
}

// Refill the reference cache when it is empty (fresh deploy, wiped table) or older
// than a day, so matching never silently runs against nothing. One sync at a time.
const REFERENCE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const REFERENCE_RETRY_MS = 5 * 60 * 1000;
let lastReferenceCheck = 0;
let referenceSync: Promise<void> | null = null;

export async function ensureCare360Reference(): Promise<void> {
  if (referenceSync) return referenceSync;
  if (Date.now() - lastReferenceCheck < REFERENCE_RETRY_MS) return;

  referenceSync = (async () => {
    try {
      const row = await queryOne<{ branches: string; lookups: string; newest: Date | null }>(
        `SELECT (SELECT COUNT(*) FROM "Care360Branch")::text AS "branches",
                (SELECT COUNT(*) FROM "Care360Lookup")::text AS "lookups",
                (SELECT MAX("updatedAt") FROM "Care360Lookup") AS "newest"`
      );
      const empty = Number(row?.branches ?? 0) === 0 || Number(row?.lookups ?? 0) === 0;
      const stale = !!row?.newest && Date.now() - new Date(row.newest).getTime() > REFERENCE_MAX_AGE_MS;
      if (empty || stale) {
        const counts = await syncCare360Reference();
        console.log(`[care360] Reference cache ${empty ? "was empty" : "was stale"} — synced`, counts);
      }
    } catch (err) {
      console.warn("[care360] Reference cache refresh failed:", err instanceof Error ? err.message : err);
    } finally {
      lastReferenceCheck = Date.now();
      referenceSync = null;
    }
  })();
  return referenceSync;
}

export async function getBranches(): Promise<{ refId: string; name: string; slug: string | null }[]> {
  const rows = await query<{ branchId: string; name: string; slug: string | null }>(
    `SELECT "branchId", "name", "slug" FROM "Care360Branch" ORDER BY "name" ASC`
  );
  return rows.map((r) => ({ refId: r.branchId, name: r.name, slug: r.slug }));
}

export async function getLookup(type: LookupType): Promise<{ refId: string; name: string }[]> {
  const rows = await query<{ refId: string; name: string }>(
    `SELECT "refId", "name" FROM "Care360Lookup" WHERE "type" = $1 ORDER BY "name" ASC`,
    [type]
  );
  return rows.map((r) => ({ refId: r.refId, name: r.name }));
}

/** Resolve a stored Care360 id back to its display name, for the inbox panel. */
export async function nameForId(type: LookupType | "branch", refId: string): Promise<string | null> {
  if (!refId) return null;
  if (type === "branch") {
    const b = await queryOne<{ name: string }>(
      `SELECT "name" FROM "Care360Branch" WHERE "branchId" = $1`,
      [refId]
    );
    return b?.name ?? null;
  }
  const row = await queryOne<{ name: string }>(
    `SELECT "name" FROM "Care360Lookup" WHERE "type" = $1 AND "refId" = $2`,
    [type, refId]
  );
  return row?.name ?? null;
}

// ---------------------------------------------------------------------------
// Users (assignees)
// ---------------------------------------------------------------------------

export interface Care360User {
  id: string;
  name: string;
  managerName: string | null;
  leadName: string | null;
  employeeId: string | null;
}

interface RawCare360User {
  id: string | number;
  name: string;
  managerName?: string | null;
  leadName?: string | null;
  employeeId?: string | number | null;
}

// Users come from LIVE Care360 even while applicant submission points at staging,
// so this has its own setting. Falls back to CARE360_API_URL if unset.
function getUsersBaseUrl(): string {
  const url = process.env.CARE360_USERS_API_URL || process.env.CARE360_API_URL;
  if (!url) {
    throw new Error("CARE360_USERS_API_URL is not set. Set it to the live Care360 base URL.");
  }
  return url.replace(/\/$/, "");
}

const USERS_TTL_MS = 5 * 60 * 1000;
let usersCache: { at: number; users: Care360User[] } | null = null;

/**
 * The same unfiltered list Care360's own recruitment screens use
 * (`dropdowns/users-all`), via its public `/non-auth/users-all` twin.
 * Cached for a few minutes; pass `fresh` to bypass.
 */
export async function getCare360Users(fresh = false): Promise<Care360User[]> {
  if (!fresh && usersCache && Date.now() - usersCache.at < USERS_TTL_MS) {
    return usersCache.users;
  }

  const res = await fetch(`${getUsersBaseUrl()}/non-auth/users-all`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Care360 GET /non-auth/users-all failed: ${res.status}`);
  }
  const body = (await res.json()) as Care360Envelope<{ records: RawCare360User[] } | RawCare360User[]>;
  if (body.status !== true) {
    throw new Error(body.message || "Care360 refused the users request");
  }

  const raw = Array.isArray(body.data) ? body.data : body.data?.records ?? [];
  const users = raw
    .filter((u) => u && u.id != null && u.name)
    .map((u) => ({
      id: String(u.id),
      name: String(u.name).trim(),
      managerName: u.managerName ?? null,
      leadName: u.leadName ?? null,
      employeeId: u.employeeId != null ? String(u.employeeId) : null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  usersCache = { at: Date.now(), users };
  return users;
}

// ---------------------------------------------------------------------------
// Submission
// ---------------------------------------------------------------------------

export interface Care360SubmitResult {
  ok: boolean;
  applicantId?: string;
  message: string;
  errors: string[];
  httpStatus: number;
  rawBody: string;
}

/** Flatten whatever shape Care360 puts in `errors` into readable strings. */
function flattenErrors(errors: unknown): string[] {
  if (!errors) return [];
  if (Array.isArray(errors)) {
    return errors.flatMap((e) => {
      if (typeof e === "string") return [e];
      if (e && typeof e === "object") return Object.values(e as Record<string, unknown>).map(String);
      return [String(e)];
    });
  }
  if (typeof errors === "object") {
    return Object.entries(errors as Record<string, unknown>).map(
      ([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`
    );
  }
  return [String(errors)];
}

/**
 * POST the completed form to Care360.
 *
 * Never throws on a business rejection (duplicate NI number, duplicate email,
 * validation failure) — those come back as ok:false with the messages Care360
 * gave us, so the caller can show them to the applicant and to the inbox.
 */
export async function submitApplicant(formData: ApplicantFormData): Promise<Care360SubmitResult> {
  const payload = buildApplicantPayload(formData);

  const body = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    body.append(key, value);
  }

  let res: Response;
  try {
    res = await fetch(`${getBaseUrl()}/non-auth/applicant-store`, {
      method: "POST",
      headers: { Accept: "application/json" },
      body,
    });
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Network error contacting Care360",
      errors: [],
      httpStatus: 0,
      rawBody: "",
    };
  }

  const text = await res.text();
  console.log(`[care360] POST /non-auth/applicant-store → ${res.status}`, text.slice(0, 2000));

  let parsed: Care360Envelope<unknown> | null = null;
  try {
    parsed = JSON.parse(text) as Care360Envelope<unknown>;
  } catch {
    return {
      ok: false,
      message: `Care360 returned a non-JSON response (HTTP ${res.status}).`,
      errors: [],
      httpStatus: res.status,
      rawBody: text,
    };
  }

  const errors = flattenErrors(parsed.errors);

  if (!res.ok || parsed.status !== true) {
    return {
      ok: false,
      message: parsed.message || `Care360 rejected the application (HTTP ${res.status}).`,
      errors,
      httpStatus: res.status,
      rawBody: text,
    };
  }

  // On success `data` is the new applicant id, e.g. "q2z254x2".
  const applicantId = typeof parsed.data === "string" ? parsed.data : undefined;

  return {
    ok: true,
    applicantId,
    message: parsed.message || "Record created successfully",
    errors,
    httpStatus: res.status,
    rawBody: text,
  };
}
