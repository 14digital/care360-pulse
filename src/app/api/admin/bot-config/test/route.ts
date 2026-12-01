import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import type { WhatsAppConfig } from "@/types/db";
import { DEFAULT_AI_MODEL } from "@/lib/models";
import { composeReply, extractFormData } from "@/lib/ai";
import { APPLICANT_INTAKE_PROMPT } from "@/lib/prompts";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const { message, systemPrompt, model } = body;

  if (!message?.trim()) {
    return NextResponse.json({ error: "Message required" }, { status: 400 });
  }

  const config = await queryOne<Pick<WhatsAppConfig, "aiSystemPrompt" | "aiModel">>(
    `SELECT "aiSystemPrompt", "aiModel" FROM "WhatsAppConfig" WHERE "isActive" = TRUE LIMIT 1`
  );
  const prompt = systemPrompt?.trim() || config?.aiSystemPrompt || APPLICANT_INTAKE_PROMPT;
  const aiModel = model || config?.aiModel || DEFAULT_AI_MODEL;

  // Runs both halves of a real turn so the admin sees the reply AND what the
  // extractor picked out of the same message.
  const history = [{ senderType: "CLIENT", content: message }];
  const today = new Date().toISOString().slice(0, 10);
  const dateContext = `\n\nToday is ${today}. UK dates are day-first.`;

  try {
    const [reply, extracted] = await Promise.all([
      composeReply(history, prompt, aiModel),
      extractFormData(history, {}, dateContext, aiModel),
    ]);
    return NextResponse.json({ ...reply, form_updates: extracted });
  } catch (err) {
    console.error("Bot test error:", err);
    return NextResponse.json({ error: describeAiError(err) }, { status: 500 });
  }
}

/** Turn a Gemini SDK error into something an admin can act on. */
function describeAiError(err: unknown): string {
  const status = (err as { status?: number })?.status;
  const text = err instanceof Error ? err.message : String(err);
  if (status === 402 || /prepayment credits are depleted|billing/i.test(text)) {
    return "Gemini has no credit left, so the bot can't reply (on WhatsApp too). Top up billing in Google AI Studio: ai.studio/projects.";
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(text)) {
    return "Gemini rate limit or quota reached. Wait a minute and try again, or raise the quota in Google AI Studio.";
  }
  if (status === 401 || status === 403 || /API key/i.test(text)) {
    return "Gemini rejected the API key. Check GEMINI_API_KEY in the server settings.";
  }
  if (status === 404 || /not found|model/i.test(text)) {
    return "Gemini doesn't recognise the selected model. Pick another model and try again.";
  }
  return "The AI call failed. See the server log for details.";
}
