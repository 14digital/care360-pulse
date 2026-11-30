import { GoogleGenAI } from "@google/genai";
import { DEFAULT_AI_MODEL } from "@/lib/models";
import { getBranches, getLookup, nameForId, LookupType } from "@/lib/care360";
import { ApplicantField, ApplicantFormData, FIELD_LABELS } from "@/lib/applicant-form";

export interface ResolveResult {
  refId: string | null;
  name: string | null;
  via: "exact" | "llm" | "none";
  suggestions: string[];
}

function normalize(s: string): string {
  return s.toLowerCase().trim();
}

function findDirectMatch(
  input: string,
  options: { refId: string; name: string; slug?: string | null }[]
): ResolveResult | null {
  const n = normalize(input);
  if (!n) return null;

  const exact = options.find(
    (o) => normalize(o.name) === n || (o.slug && normalize(o.slug) === n)
  );
  if (exact) {
    return { refId: exact.refId, name: exact.name, via: "exact", suggestions: [] };
  }

  const partial = options.filter((o) => normalize(o.name).includes(n));
  if (partial.length === 1) {
    return { refId: partial[0].refId, name: partial[0].name, via: "exact", suggestions: [] };
  }

  return null;
}

async function matchWithAI(
  input: string,
  options: { refId: string; name: string }[],
  label: string
): Promise<{ refId: string; name: string } | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || options.length === 0) return null;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const list = options.map((o) => o.name).join("\n");
    const response = await ai.models.generateContent({
      model: DEFAULT_AI_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Match the applicant's ${label} ("${input}") to the closest option from this list. Return the exact option text, or "NONE" if nothing fits.\n\n${list}`,
            },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "object",
          properties: { choice: { type: "string" } },
          required: ["choice"],
        },
      },
    });

    const text = response.text;
    if (!text) return null;
    const { choice } = JSON.parse(text) as { choice: string };
    if (!choice || choice.trim().toUpperCase() === "NONE") return null;

    const hit = options.find((o) => normalize(o.name) === normalize(choice));
    return hit ? { refId: hit.refId, name: hit.name } : null;
  } catch (err) {
    console.warn(`[care360-resolve] AI match failed for ${label}:`, err);
    return null;
  }
}

export async function resolveLookup(type: LookupType, input: string): Promise<ResolveResult> {
  const options = await getLookup(type);
  if (options.length === 0) {
    return { refId: null, name: null, via: "none", suggestions: [] };
  }

  const direct = findDirectMatch(input, options);
  if (direct) return direct;

  const picked = await matchWithAI(input, options, type);
  if (picked) {
    return { refId: picked.refId, name: picked.name, via: "llm", suggestions: [] };
  }

  const suggestions = type === "nationality" ? [] : options.map((o) => o.name);
  return { refId: null, name: null, via: "none", suggestions };
}

export async function resolveBranch(input: string): Promise<ResolveResult> {
  const options = await getBranches();
  if (options.length === 0) {
    return { refId: null, name: null, via: "none", suggestions: [] };
  }

  const direct = findDirectMatch(input, options);
  if (direct) return direct;

  const picked = await matchWithAI(
    input,
    options.map((o) => ({ refId: o.refId, name: o.name })),
    "branch / area"
  );
  if (picked) {
    return { refId: picked.refId, name: picked.name, via: "llm", suggestions: [] };
  }

  return { refId: null, name: null, via: "none", suggestions: options.map((o) => o.name) };
}

export function looksLikeRefId(value: string): boolean {
  return /^[a-z0-9]{1,10}$/.test(value.trim());
}

const ID_FIELDS: [ApplicantField, LookupType | "branch"][] = [
  ["carerCountryId", "nationality"],
  ["carerEthnicGroup", "ethnicity"],
  ["carerReligiousGroup", "religion"],
  ["carerBranchId", "branch"],
];

export async function resolveFormIds(
  updates: Partial<ApplicantFormData>,
  stored: ApplicantFormData
): Promise<{ resolved: Partial<ApplicantFormData>; unresolved: string[] }> {
  const out = { ...updates };
  const unresolved: string[] = [];

  for (const [field, type] of ID_FIELDS) {
    const raw = out[field];
    if (typeof raw !== "string" || !raw.trim()) continue;

    if (raw === stored[field]) continue;
    if (looksLikeRefId(raw) && (await nameForId(type, raw))) continue;

    const result = type === "branch" ? await resolveBranch(raw) : await resolveLookup(type, raw);

    if (result.refId) {
      (out as Record<string, unknown>)[field] = result.refId;
    } else {
      delete out[field];
      const options = result.suggestions.length ? ` Options: ${result.suggestions.join(", ")}.` : "";
      unresolved.push(`Could not match "${raw}" for ${FIELD_LABELS[field]}.${options}`);
    }
  }

  return { resolved: out, unresolved };
}
