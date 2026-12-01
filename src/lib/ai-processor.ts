import { query, queryOne, execute } from "@/lib/db";
import type { Conversation, MessageSenderType, WhatsAppConfig } from "@/types/db";
import { DEFAULT_AI_MODEL } from "@/lib/models";
import { broadcastEvent } from "@/lib/realtime";
import { sendPushToUser } from "@/lib/push";
import { composeReply, extractFormData } from "@/lib/ai";
import { sendTextMessage, isWindowOpen } from "@/lib/whatsapp";
import { assignConversationRoundRobin } from "@/lib/assignment";
import { getOrCreateProfile, mergeProfileUpdates } from "@/lib/applicant-profile";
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
  validateField,
} from "@/lib/applicant-form";

// How many fields the model is allowed to ask about in one message. The web form
// asks everything at once; on WhatsApp that reads as an interrogation.
const ASK_BATCH = 2;

function buildDateContext(): string {
  const now = new Date();
  const iso = now.toISOString().slice(0, 10);
  return `\n\nToday's date is ${iso}. Convert UK dates and relative dates to YYYY-MM-DD.`;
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
    const updated =
      Object.keys(clean).length > 0
        ? await mergeProfileUpdates(clientWaNumber, clean)
        : profile;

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

    await sendAndRecord(conversationId, clientWaNumber, aiResult.message);

    console.log(
      `[intake] ${conversationId} — stored ${Object.keys(clean).length} field(s), ${missingRequired(updated.formData).length} still missing`
    );

    // Auto-submit: the applicant confirmed AND the data actually holds up.
    if (
      aiResult.ready_to_submit &&
      corrections.length === 0 &&
      allRequiredFilled(updated.formData)
    ) {
      const outcome = await submitApplicantForNumber(clientWaNumber);

      if (outcome.ok) {
        await sendAndRecord(
          conversationId,
          clientWaNumber,
          "Your application has been submitted. Our recruitment team will review it and be in touch soon. Thank you for applying to Assisted Lives."
        );
        await execute(
          `UPDATE "Conversation" SET "leadStatus" = 'CONVERTED' WHERE "id" = $1`,
          [conversationId]
        );
      } else {
        console.warn(`[intake] Auto-submit failed for ${clientWaNumber}: ${outcome.message}`);
        await sendAndRecord(conversationId, clientWaNumber, outcome.applicantMessage);

        // A backend rejection needs a person to look at it; a merely incomplete
        // form does not — the bot just keeps asking.
        if (outcome.reason === "rejected" || outcome.reason === "duplicate") {
          await flagForHuman(
            conversationId,
            clientWaNumber,
            conversation.clientName,
            `Submission failed: ${outcome.message}`,
            !!conversation.assignedToId
          );
        }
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
