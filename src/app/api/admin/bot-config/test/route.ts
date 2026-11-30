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
    return NextResponse.json({ error: "AI call failed. Check GEMINI_API_KEY and model name." }, { status: 500 });
  }
}
