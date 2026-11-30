import { DownloadedMedia } from "@/lib/whatsapp-media";

export type MediaKind = "audio" | "image" | "document";

export function mediaKindFor(mimeType: string): MediaKind | null {
  const base = mimeType.split(";")[0].trim().toLowerCase();
  if (base.startsWith("audio/")) return "audio";
  if (base.startsWith("image/")) return "image";
  if (base === "application/pdf") return "document";
  return null;
}

const IMAGE_PROMPT =
  "Read the text and personal/job details in this image and return them in plain English. If unreadable, reply UNREADABLE.";

const DOCUMENT_PROMPT =
  "Extract the applicant's personal and job application details from this PDF in plain English. If unreadable, reply UNREADABLE.";

export interface MediaExtractResult {
  text: string | null;
  kind: MediaKind;
}

function getOpenAiKey(): string {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY not set");
  return apiKey;
}

function extensionForAudioMime(mimeType: string): string {
  const base = mimeType.split(";")[0].trim().toLowerCase();
  if (base.includes("ogg")) return "ogg";
  if (base.includes("mpeg") || base.includes("mp3")) return "mp3";
  if (base.includes("mp4") || base.includes("m4a")) return "m4a";
  if (base.includes("wav")) return "wav";
  if (base.includes("webm")) return "webm";
  if (base.includes("flac")) return "flac";
  return "ogg";
}

async function transcribeAudioWithWhisper(media: DownloadedMedia): Promise<string | null> {
  const apiKey = getOpenAiKey();
  const buffer = Buffer.from(media.base64, "base64");
  const ext = extensionForAudioMime(media.mimeType);
  const blob = new Blob([buffer], { type: media.mimeType });

  const form = new FormData();
  form.append("file", blob, `voice-note.${ext}`);
  form.append("model", "whisper-1");
  form.append("response_format", "text");

  // Translations endpoint outputs English whether the applicant spoke English or another language.
  const res = await fetch("https://api.openai.com/v1/audio/translations", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });

  if (!res.ok) {
    throw new Error(`Whisper API error ${res.status}: ${await res.text()}`);
  }

  const text = (await res.text()).trim();
  return text || null;
}

async function extractVisualOrPdfWithOpenAI(
  media: DownloadedMedia,
  kind: "image" | "document"
): Promise<string | null> {
  const apiKey = getOpenAiKey();
  const model = process.env.OPENAI_VISION_MODEL || "gpt-4o";

  const contentPart =
    kind === "image"
      ? {
          type: "image_url",
          image_url: { url: `data:${media.mimeType};base64,${media.base64}` },
        }
      : {
          type: "file",
          file: {
            filename: "document.pdf",
            file_data: `data:application/pdf;base64,${media.base64}`,
          },
        };

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        {
          role: "user",
          content: [
            contentPart,
            { type: "text", text: kind === "image" ? IMAGE_PROMPT : DOCUMENT_PROMPT },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`OpenAI media OCR error ${res.status}: ${await res.text()}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text || text.toUpperCase() === "UNREADABLE") return null;
  return text;
}

/**
 * Extract plain text from WhatsApp voice notes (OpenAI Whisper),
 * images (OpenAI Vision OCR), and PDFs (OpenAI document reader).
 */
export async function extractFromMedia(
  media: DownloadedMedia
): Promise<MediaExtractResult> {
  const kind = mediaKindFor(media.mimeType);
  if (!kind) return { text: null, kind: "document" };

  if (kind === "audio") {
    const text = await transcribeAudioWithWhisper(media);
    return { text, kind };
  }

  const text = await extractVisualOrPdfWithOpenAI(media, kind);
  return { text, kind };
}

export function wrapExtractedText(kind: MediaKind, text: string): string {
  switch (kind) {
    case "audio":
      return `[Voice note transcript]\n${text}`;
    case "image":
      return `[Information read from a photo the applicant sent]\n${text}`;
    case "document":
      return `[Information read from a document the applicant sent]\n${text}`;
  }
}
