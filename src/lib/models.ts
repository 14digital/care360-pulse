// The Gemini model used everywhere: intake replies, voice-note transcription,
// document parsing, and lookup disambiguation.
//
// Kept in one place so the bot-config override and the internal helpers can never
// drift onto different models.
export const DEFAULT_AI_MODEL = "gemini-3.6-flash";

// Offered in the admin bot-config dropdown. All support the multimodal input the
// media pipeline needs (audio, images, PDF).
export const AI_MODEL_OPTIONS = [
  { value: "gemini-3.6-flash", label: "Gemini 3.6 Flash (Default)" },
  { value: "gemini-3.5-flash", label: "Gemini 3.5 Flash" },
  { value: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro Preview" },
  { value: "gemini-3-flash-preview", label: "Gemini 3 Flash Preview" },
] as const;
