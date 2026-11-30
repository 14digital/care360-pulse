import { GoogleGenAI } from "@google/genai";
import { DEFAULT_AI_MODEL } from "@/lib/models";
import { EXTRACTION_PROMPT } from "@/lib/prompts";
import type { ApplicantFormData } from "@/lib/applicant-form";
import {
  TITLES,
  GENDERS,
  AVAILABILITIES,
  YES_NO,
  DRIVER_FLAGS,
} from "@/lib/applicant-form";

export interface MessageInput {
  senderType: string;
  content: string;
  transcript?: string | null;
}

export interface ComposeResult {
  message: string;
  ready_to_submit?: boolean;
  needs_human?: boolean;
  needs_human_reason?: string;
}

const NOT_STATED = "not_stated";

const FORM_UPDATE_PROPERTIES = {
  carerTitle: { type: "string", enum: [...TITLES, NOT_STATED] },
  carerForename: { type: "string" },
  carerSurname: { type: "string" },
  carerDOB: { type: "string" },
  niNumber: { type: "string" },
  carerGender: { type: "string", enum: [...GENDERS, NOT_STATED] },
  carerAvailability: { type: "string", enum: [...AVAILABILITIES, NOT_STATED] },
  referredForJob: { type: "string", enum: [...YES_NO, NOT_STATED] },
  carerReferredBy: { type: "string" },
  availabilityJson: { type: "string" },
  carerEthnicGroup: { type: "string" },
  carerReligiousGroup: { type: "string" },
  carerPostcode: { type: "string" },
  carerAddress1: { type: "string" },
  carerAddress2: { type: "string" },
  carerAddressTown: { type: "string" },
  carerMobileNumber: { type: "string" },
  carerEmail: { type: "string" },
  carerCountryId: { type: "string" },
  languageSkillsJson: { type: "string" },
  carerBranchId: { type: "string" },
  positionAppliedFor: { type: "string" },
  canStart: { type: "string" },
  employmentHistoryDetails: { type: "string" },
  educationTraining: { type: "string" },
  hasUkDrivingLicense: { type: "string", enum: [...YES_NO, NOT_STATED] },
  carerIsDriver: { type: "string", enum: [...DRIVER_FLAGS, NOT_STATED] },
  eligibleToWorkUk: { type: "string", enum: [...YES_NO, NOT_STATED] },
  carerCommunication: { type: "string" },
  criminalRecord: { type: "string", enum: [...YES_NO, NOT_STATED] },
  criminalRecordDetails: { type: "string" },
};

const FORM_UPDATE_KEYS = Object.keys(FORM_UPDATE_PROPERTIES);

const COMPOSE_SCHEMA = {
  type: "object",
  properties: {
    message: { type: "string" },
    ready_to_submit: { type: "boolean" },
    needs_human: { type: "boolean" },
    needs_human_reason: { type: "string" },
  },
  required: ["message"],
};

function buildGeminiHistory(messages: MessageInput[]) {
  return messages
    .filter((m) => m.senderType !== "SYSTEM")
    .map((m) => ({
      role: m.senderType === "CLIENT" ? ("user" as const) : ("model" as const),
      parts: [{ text: (m.transcript?.trim() || m.content) ?? "" }],
    }))
    .filter((m) => m.parts[0].text !== "");
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY not set");
  return new GoogleGenAI({ apiKey });
}

export async function extractFormData(
  history: MessageInput[],
  currentData: ApplicantFormData,
  dateContext: string,
  model = DEFAULT_AI_MODEL
): Promise<Partial<ApplicantFormData>> {
  const turns = buildGeminiHistory(history);
  if (turns.length === 0) return {};

  const known = Object.keys(currentData).length
    ? JSON.stringify(currentData, null, 2)
    : "(none yet)";

  const systemInstruction = `${EXTRACTION_PROMPT}
${dateContext}

Already collected:
${known}`;

  const latest = turns[turns.length - 1].parts[0].text;
  const earlier = turns
    .slice(0, -1)
    .map((t) => `${t.role === "user" ? "Applicant" : "Assistant"}: ${t.parts[0].text}`)
    .join("\n");

  const task = `${earlier ? `Recent context:\n${earlier}\n\n` : ""}Latest message:\n"""\n${latest}\n"""\n\nExtract any fields mentioned and return the JSON object.`;

  try {
    const response = await getClient().models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ text: task }] }],
      config: {
        systemInstruction,
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: {
          type: "object",
          properties: FORM_UPDATE_PROPERTIES,
          required: FORM_UPDATE_KEYS,
        },
      },
    });

    const text = response.text;
    if (!text) return {};

    const parsed = JSON.parse(text) as Record<string, unknown>;
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v === null || v === undefined) continue;
      if (typeof v === "string" && (v.trim() === "" || v === NOT_STATED)) continue;
      clean[k] = v;
    }
    return clean as Partial<ApplicantFormData>;
  } catch (err) {
    console.error("[ai] extractFormData failed:", err);
    return {};
  }
}

export async function composeReply(
  history: MessageInput[],
  systemPrompt: string,
  model = DEFAULT_AI_MODEL
): Promise<ComposeResult> {
  const contents = buildGeminiHistory(history);
  if (contents.length === 0) throw new Error("No messages to process");

  if (contents[contents.length - 1].role !== "user") {
    throw new Error("Conversation must end with an applicant message");
  }

  const response = await getClient().models.generateContent({
    model,
    contents,
    config: {
      systemInstruction: systemPrompt,
      responseMimeType: "application/json",
      responseSchema: COMPOSE_SCHEMA,
    },
  });

  const text = response.text;
  if (!text) throw new Error("Gemini returned empty response");

  return JSON.parse(text) as ComposeResult;
}
