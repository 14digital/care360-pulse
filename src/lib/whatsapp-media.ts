// Downloading media the applicant sends on WhatsApp.
//
// Meta gives the webhook only a media id. Turning that into bytes is two hops:
//   1. GET /{media-id}          → a short-lived, single-use download URL
//   2. GET that URL             → the actual bytes
// Both hops need the same Bearer token as the send API.

const GRAPH_API_URL = "https://graph.facebook.com/v19.0";

// Keep downloads under 15 MB (well within OpenAI Whisper's 25 MB limit and WhatsApp caps).
export const MAX_MEDIA_BYTES = 15 * 1024 * 1024;

export const SUPPORTED_MIME_PREFIXES = ["audio/", "image/"] as const;
export const SUPPORTED_MIME_EXACT = ["application/pdf"] as const;

export function isSupportedMime(mime: string): boolean {
  const base = mime.split(";")[0].trim().toLowerCase();
  if ((SUPPORTED_MIME_EXACT as readonly string[]).includes(base)) return true;
  return SUPPORTED_MIME_PREFIXES.some((p) => base.startsWith(p));
}

function getAccessToken(): string {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token) throw new Error("WHATSAPP_ACCESS_TOKEN not set");
  return token;
}

export interface DownloadedMedia {
  base64: string;
  /** Base mime with any codec suffix stripped — what Gemini wants. */
  mimeType: string;
  bytes: number;
}

export class MediaTooLargeError extends Error {
  constructor(public readonly bytes: number) {
    super(`Media is ${Math.round(bytes / 1024 / 1024)} MB, over the ${MAX_MEDIA_BYTES / 1024 / 1024} MB limit`);
    this.name = "MediaTooLargeError";
  }
}

export class UnsupportedMediaError extends Error {
  constructor(public readonly mimeType: string) {
    super(`Unsupported media type: ${mimeType}`);
    this.name = "UnsupportedMediaError";
  }
}

/**
 * Resolve a WhatsApp media id and download it.
 * Throws MediaTooLargeError / UnsupportedMediaError so the caller can reply with
 * a specific, useful message rather than a generic failure.
 */
export async function downloadWhatsAppMedia(mediaId: string): Promise<DownloadedMedia> {
  const accessToken = getAccessToken();

  const metaRes = await fetch(`${GRAPH_API_URL}/${mediaId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!metaRes.ok) {
    throw new Error(`WhatsApp media lookup failed: ${metaRes.status} ${await metaRes.text()}`);
  }

  const meta = (await metaRes.json()) as {
    url?: string;
    mime_type?: string;
    file_size?: number;
  };
  if (!meta.url) throw new Error("WhatsApp media lookup returned no URL");

  const rawMime = meta.mime_type ?? "application/octet-stream";
  const mimeType = rawMime.split(";")[0].trim().toLowerCase();

  if (!isSupportedMime(mimeType)) throw new UnsupportedMediaError(mimeType);
  if (meta.file_size && meta.file_size > MAX_MEDIA_BYTES) throw new MediaTooLargeError(meta.file_size);

  // The download URL is on a Meta CDN host but still requires the Bearer token.
  const fileRes = await fetch(meta.url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!fileRes.ok) {
    throw new Error(`WhatsApp media download failed: ${fileRes.status}`);
  }

  const buffer = Buffer.from(await fileRes.arrayBuffer());
  // file_size is not always present on the metadata, so re-check after download.
  if (buffer.byteLength > MAX_MEDIA_BYTES) throw new MediaTooLargeError(buffer.byteLength);

  return {
    base64: buffer.toString("base64"),
    mimeType,
    bytes: buffer.byteLength,
  };
}
