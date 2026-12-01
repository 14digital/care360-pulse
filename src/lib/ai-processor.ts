import { query, queryOne, execute } from "@/lib/db";
import type { Conversation, MessageSenderType, WhatsAppConfig } from "@/types/db";
import { DEFAULT_AI_MODEL } from "@/lib/models";
import { broadcastEvent } from "@/lib/realtime";
import { sendPushToUser } from "@/lib/push";
import { composeReply, extractFormData } from "@/lib/ai";
import { sendTextMessage, isWindowOpen } from "@/lib/whatsapp";
import { assignConversationRoundRobin } from "@/lib/assignment";
import { clearProfileFields, getOrCreateProfile, mergeProfileUpdates } from "@/lib/applicant-profile";
import { submitApplicantForNumber } from "@/lib/applicant-submit";
import { resolveFormIds } from "@/lib/care360-resolve";
import { ensureCare360Reference, getBranches, getLookup, nameForId } from "@/lib/care360";
import {
  ApplicantField,
  ApplicantFormData,
  FIELD_LABELS,
  allRequiredFilled,
  isFilled,
  missingRequired,
  validateAll,
  validateField,
} from "@/lib/applicant-form";

// How many fields the model is allowed to ask about in one message. The web form
// asks everything at once; on WhatsApp that reads as an interrogation.
const ASK_BATCH = 2;

function buildDateContext(): string {
  const now = new Date();
  const iso = now.toISOString().slice(0, 10);
  const uk = `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  return `\n\nToday's date is ${uk} (${iso}). When extracting, convert UK (day-first) and relative dates to YYYY-MM-DD. When writing to the applicant, always write dates as DD/MM/YYYY (e.g. 08/12/2026), never YYYY-MM-DD or "Dec 8th".`;
}

async function buildMemoryContext(
  waNumber: string,
  data: ApplicantFormData,
  submittedId: string | null
): Promise<string> {
  const shown: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (!isFilled(v)) continue;
    shown[k] = v;
  }

  const idFields: [ApplicantField, "nationality" | "ethnicity" | "religion" | "branch"][] = [
    ["carerCountryId", "nationality"],
    ["carerEthnicGroup", "ethnicity"],
    ["carerReligiousGroup", "religion"],
    ["carerBranchId", "branch"],
  ];
  for (const [field, type] of idFields) {
    const value = data[field];
    if (typeof value === "string" && value) {
      const name = await nameForId(type, value);
      if (name) shown[field] = name;
    }
  }

  const memoryJson = Object.keys(shown).length
    ? JSON.stringify(shown, null, 2)
    : "(none yet)";

  return `\n\nAlready collected (do not ask again):\nWhatsApp: +${waNumber}\n${memoryJson}\nSubmitted: ${submittedId ?? "no"}`;
}

// Fields whose answer must be one of Care360's own options. The bot is shown the
// real list so it never invents choices that can't be saved.
const OPTION_FIELDS: Partial<Record<ApplicantField, "ethnicity" | "religion" | "branch">> = {
  carerEthnicGroup: "ethnicity",
  carerReligiousGroup: "religion",
  carerBranchId: "branch",
};

async function optionNames(type: "ethnicity" | "religion" | "branch"): Promise<string[]> {
  await ensureCare360Reference();
  const rows = type === "branch" ? await getBranches() : await getLookup(type);
  return rows.map((r) => r.name);
}

async function buildNextToAsk(data: ApplicantFormData): Promise<string> {
  const missing = missingRequired(data);

  if (missing.length === 0) {
    return `\n\nNext to ask: none (all required fields collected). Send a short summary and ask them to confirm submission. Set ready_to_submit true only after they confirm.`;
  }

  const batch = missing.slice(0, ASK_BATCH);
  const lines = await Promise.all(
    batch.map(async (f) => {
      const type = OPTION_FIELDS[f];
      if (!type) return `- ${f} (${FIELD_LABELS[f]})`;
      const names = await optionNames(type);
      return names.length
        ? `- ${f} (${FIELD_LABELS[f]}). Care360 only accepts these options: ${names.join("; ")}`
        : `- ${f} (${FIELD_LABELS[f]})`;
    })
  );

  return `\n\nNext to ask:\n${lines.join("\n")}`;
}

/** Answers we couldn't save this turn — the bot asks again in its own words. */
function buildCorrections(corrections: string[]): string {
  if (corrections.length === 0) return "";
  return `\n\nThe applicant's last answer could not be saved for these, so ask about them again before anything else, kindly and in your own words (never quote this text, never say "could not match"). If close options are listed, offer just those, briefly:\n${corrections.map((c) => `- ${c}`).join("\n")}`;
}

/**
 * Reject values that fail validation instead of storing them, and return the
 * message to append so the applicant is told exactly what to fix.
 */
function screenInvalid(
  updates: Partial<ApplicantFormData>,
  stored: ApplicantFormData
): { clean: Partial<ApplicantFormData>; problems: string[] } {
  const clean = { ...updates };
  const problems: string[] = [];
  const context = { ...stored, ...updates };

  for (const key of Object.keys(updates) as ApplicantField[]) {
    const message = validateField(key, updates[key], context);
    if (message) {
      delete clean[key];
      problems.push(message);
    }
  }

  return { clean, problems };
}

type SubmitOutcome = Awaited<ReturnType<typeof submitApplicantForNumber>>;

/**
 * Fields the applicant can correct themselves: our own validation failures, or a
 * Care360 rejection whose errors are all keyed by fields we collect
 * ("niNumber: The ni number, contain only…").
 */
function fixableFields(outcome: SubmitOutcome): ApplicantField[] {
  if (outcome.ok) return [];
  const errors = "errors" in outcome && Array.isArray(outcome.errors) ? outcome.errors : [];
  if (outcome.reason !== "invalid" && outcome.reason !== "rejected") return [];

  const known = new Set(Object.keys(FIELD_LABELS));
  const byLabel = new Map(Object.entries(FIELD_LABELS).map(([k, v]) => [v.toLowerCase(), k]));
  const fields: string[] = [];
  for (const e of errors) {
    const key = String(e).split(":")[0].trim();
    const field = known.has(key) ? key : byLabel.get(key.toLowerCase());
    if (!field) return []; // an error we can't map → let a person look at it
    fields.push(field);
  }
  return [...new Set(fields)] as ApplicantField[];
}

function fixMessage(outcome: SubmitOutcome, fields: ApplicantField[]): string {
  if (fields.includes("niNumber")) {
    return "Could you send me your National Insurance number again? It's 2 letters, 6 numbers and a letter, like QQ 12 34 56 C.";
  }
  // Our own validator's message is already written for the applicant; Care360's
  // raw text is not, so for its rejections just ask for the field again.
  if (!outcome.ok && outcome.reason === "invalid") return outcome.applicantMessage;
  const labels = fields.map((f) => FIELD_LABELS[f].toLowerCase()).join(" and ");
  return `Could you send me your ${labels} again?`;
}

async function flagForHuman(
  conversationId: string,
  clientWaNumber: string,
  clientName: string | null,
  reason: string,
  alreadyAssigned: boolean
): Promise<void> {
  if (alreadyAssigned) {
    await execute(
      `UPDATE "Conversation"
       SET "needsHumanAt" = NOW(), "needsHumanReason" = $2
       WHERE "id" = $1`,
      [conversationId, reason.slice(0, 500)]
    );
  } else {
    await execute(
      `UPDATE "Conversation"
       SET "needsHumanAt" = NOW(), "needsHumanReason" = $2, "status" = 'UNASSIGNED_QUEUE'
       WHERE "id" = $1`,
      [conversationId, reason.slice(0, 500)]
    );
  }

  const who = clientName || `+${clientWaNumber}`;
  const title = "Applicant needs a human";
  const body = `${who}: ${reason}`;

  const admins = await query<{ id: string }>(
    `SELECT "id" FROM "User" WHERE "role" = 'ADMIN' AND "isActive" = TRUE`
  );

  await Promise.all(
    admins.map(async (admin) => {
      await execute(
        `INSERT INTO "Notification" ("userId", "title", "body", "type", "conversationId")
         VALUES ($1, $2, $3, 'needs_human', $4)`,
        [admin.id, title, body, conversationId]
      );
      await sendPushToUser(admin.id, {
        title,
        body,
        url: alreadyAssigned ? "/conversations" : "/queue",
      });
    })
  );

  await broadcastEvent("admin", "new_notification", { title, body, conversationId });
  await broadcastEvent("admin", "needs_human", {
    conversationId,
    clientName,
    clientWaNumber,
    reason,
  });

  if (!alreadyAssigned) {
    await assignConversationRoundRobin(conversationId);
  }
}

/** Persist an outbound bot message, send it, and broadcast it to the inbox. */
async function sendAndRecord(
  conversationId: string,
  clientWaNumber: string,
  text: string
): Promise<void> {
  const saved = await queryOne<{ id: string; createdAt: Date }>(
    `INSERT INTO "Message" ("conversationId", "direction", "senderType", "content", "status")
     VALUES ($1, 'outbound', 'AI_BOT', $2, 'PENDING')
     RETURNING "id", "createdAt"`,
    [conversationId, text]
  );
  if (!saved) throw new Error("Failed to save outbound message");

  const wamid = await sendTextMessage(clientWaNumber, text);

  await execute(
    `UPDATE "Message" SET "waMessageId" = $2, "status" = 'SENT' WHERE "id" = $1`,
    [saved.id, wamid]
  );

  await broadcastEvent(`conversation-${conversationId}`, "message_received", {
    id: saved.id,
    content: text,
    senderType: "AI_BOT",
    direction: "outbound",
    createdAt: saved.createdAt,
  });
}

export async function processAIReply(
  conversationId: string,
  clientWaNumber: string
): Promise<void> {
  try {
    const conversation = await queryOne<Conversation>(
      `SELECT * FROM "Conversation" WHERE "id" = $1`,
      [conversationId]
    );
    if (!conversation) {
      console.warn(`[intake] Conversation ${conversationId} not found — skipping`);
      return;
    }

    if (!conversation.aiEnabled) {
      console.log(`[intake] aiEnabled=false for ${conversationId} — skipping`);
      return;
    }

    if (!isWindowOpen(conversation.lastClientMessageAt)) {
      console.log(`[intake] 24h window expired for ${conversationId} — skipping`);
      await execute(
        `UPDATE "Conversation" SET "aiEnabled" = FALSE WHERE "id" = $1`,
        [conversationId]
      );
      return;
    }

    const config = await queryOne<WhatsAppConfig>(
      `SELECT * FROM "WhatsAppConfig" WHERE "isActive" = TRUE LIMIT 1`
    );
    const model = config?.aiModel || DEFAULT_AI_MODEL;
    const basePrompt = config?.aiSystemPrompt?.trim()
      ? config.aiSystemPrompt
      : (await import("@/lib/prompts")).APPLICANT_INTAKE_PROMPT;

    const profile = await getOrCreateProfile(clientWaNumber);

    // Already submitted — nothing left to collect, so acknowledge and stop.
    if (profile.care360ApplicantId) {
      await sendAndRecord(
        conversationId,
        clientWaNumber,
        "Thanks for getting in touch. Your application has already been submitted and our recruitment team will contact you soon. If you need anything else, just let me know and I'll pass it on."
      );
      return;
    }

    const rawMessages = await query<{
      senderType: MessageSenderType;
      content: string;
      transcript: string | null;
    }>(
      `SELECT "senderType", "content", "transcript"
       FROM "Message"
       WHERE "conversationId" = $1
       ORDER BY "createdAt" DESC
       LIMIT 20`,
      [conversationId]
    );
    const messages = rawMessages.reverse();
    const dateContext = buildDateContext();

    // 1. Read what the applicant just told us. Extraction only needs recent context
    //    to interpret short answers like "yes" or "Bradford".
    const extracted = await extractFormData(
      messages.slice(-6),
      profile.formData,
      dateContext,
      model
    );

    // 2. Resolve free text → Care360 ids, then reject anything that fails validation.
    const { resolved, unresolved } = await resolveFormIds(extracted, profile.formData);
    const { clean, problems } = screenInvalid(resolved, profile.formData);

    // 3. Store it BEFORE composing the reply, so the next question accounts for
    //    everything we just learned — otherwise a CV gets read and the bot still
    //    asks for the date of birth that was in it.
    let updated =
      Object.keys(clean).length > 0
        ? await mergeProfileUpdates(clientWaNumber, clean)
        : profile;

    // 3b. Anything already stored that no longer passes validation (e.g. an NI
    //     number saved before the check was tightened) is cleared and asked again,
    //     so the bot never asks the applicant to confirm data Care360 will reject.
    const staleInvalid = validateAll(updated.formData);
    if (staleInvalid.length > 0) {
      updated = await clearProfileFields(clientWaNumber, staleInvalid.map((e) => e.field));
      problems.push(...staleInvalid.map((e) => `${FIELD_LABELS[e.field]}: ${e.message}`));
    }

    // 4. Now decide what to say.
    const systemPrompt =
      basePrompt +
      dateContext +
      (await buildMemoryContext(clientWaNumber, updated.formData, updated.care360ApplicantId)) +
      (await buildNextToAsk(updated.formData)) +
      buildCorrections([...problems, ...unresolved]);

    const aiResult = await composeReply(messages, systemPrompt, model);

    // Anything we refused to store is folded into the bot's own reply via
    // buildCorrections, so the applicant gets one natural message, not an error list.
    const corrections = [...problems, ...unresolved];

    const willSubmit =
      aiResult.ready_to_submit && corrections.length === 0 && allRequiredFilled(updated.formData);

    console.log(
      `[intake] ${conversationId} — stored ${Object.keys(clean).length} field(s), ${missingRequired(updated.formData).length} still missing${willSubmit ? ", submitting" : ""}`
    );

    // Not submitting this turn → just send the reply.
    if (!willSubmit) {
      await sendAndRecord(conversationId, clientWaNumber, aiResult.message);
    } else {
      // Submit FIRST and only then tell the applicant how it went — never say
      // "submitted" before Care360 has actually accepted it.
      const outcome = await submitApplicantForNumber(clientWaNumber);
      const firstName = typeof updated.formData.carerForename === "string" ? updated.formData.carerForename : "";

      if (outcome.ok) {
        await sendAndRecord(
          conversationId,
          clientWaNumber,
          `That's it${firstName ? `, ${firstName}` : ""} — your application is in! 🎉 Our recruitment team will look it over and get in touch soon. Thanks for applying to Assisted Lives.`
        );
        await execute(
          `UPDATE "Conversation" SET "leadStatus" = 'CONVERTED' WHERE "id" = $1`,
          [conversationId]
        );
        return;
      }

      console.warn(`[intake] Auto-submit failed for ${clientWaNumber}: ${outcome.message}`);

      // A detail the applicant can fix (our check, or Care360 rejecting specific
      // fields) → clear just those fields and ask again. No human needed.
      const fixable = fixableFields(outcome);
      if (fixable.length > 0) {
        await clearProfileFields(clientWaNumber, fixable);
        await sendAndRecord(
          conversationId,
          clientWaNumber,
          `Sorry${firstName ? ` ${firstName}` : ""}, one quick thing before I can send it. ${fixMessage(outcome, fixable)}`
        );
        return;
      }

      await sendAndRecord(conversationId, clientWaNumber, outcome.applicantMessage);

      // Anything else (duplicate, Care360 down, unknown rejection) needs a person.
      if (outcome.reason === "rejected" || outcome.reason === "duplicate") {
        await flagForHuman(
          conversationId,
          clientWaNumber,
          conversation.clientName,
          `Submission failed: ${outcome.message}`,
          !!conversation.assignedToId
        );
      }
      return;
    }

    if (aiResult.needs_human) {
      await flagForHuman(
        conversationId,
        clientWaNumber,
        conversation.clientName,
        aiResult.needs_human_reason || "Applicant asked for a human",
        !!conversation.assignedToId
      );
    }
  } catch (err) {
    // Runs inside after() — the response has already gone out, so we cannot throw.
    console.error(`[intake] processAIReply failed for ${conversationId}:`, err);
  }
}
