// WhatsApp Cloud API wrapper functions
// All outgoing messages use the same WHATSAPP_PHONE_NUMBER_ID

const GRAPH_API_URL = "https://graph.facebook.com/v19.0";

function getPhoneNumberId(): string {
  const id = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!id) throw new Error("WHATSAPP_PHONE_NUMBER_ID not set");
  return id;
}

function getAccessToken(): string {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token) throw new Error("WHATSAPP_ACCESS_TOKEN not set");
  return token;
}

/**
 * Send a text message via WhatsApp Cloud API
 * @returns wamid (WhatsApp message ID)
 */
export async function sendTextMessage(
  toNumber: string,
  text: string
): Promise<string> {
  const phoneNumberId = getPhoneNumberId();
  const accessToken = getAccessToken();

  const response = await fetch(
    `${GRAPH_API_URL}/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: toNumber,
        type: "text",
        text: { body: text },
      }),
    }
  );

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    console.error("WhatsApp API error:", err);
    throw new Error(`WhatsApp API error: ${response.status}`);
  }

  const data = await response.json();
  return data.messages?.[0]?.id || "";
}

/**
 * Send a template message via WhatsApp Cloud API
 * @returns wamid
 */
export async function sendTemplateMessage(
  toNumber: string,
  templateName: string,
  params: string[],
  languageCode = "en",
  buttonUrlParam?: string
): Promise<string> {
  const phoneNumberId = getPhoneNumberId();
  const accessToken = getAccessToken();

  const components: Array<Record<string, unknown>> = [];
  if (params.length > 0) {
    components.push({
      type: "body",
      parameters: params.map((p) => ({ type: "text", text: p })),
    });
  }
  if (buttonUrlParam) {
    components.push({
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", text: buttonUrlParam }],
    });
  }

  const response = await fetch(
    `${GRAPH_API_URL}/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: toNumber,
        type: "template",
        template: {
          name: templateName,
          language: { code: languageCode },
          components,
        },
      }),
    }
  );

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    console.error("WhatsApp template API error:", err);
    throw new Error(`WhatsApp API error: ${response.status}`);
  }

  const data = await response.json();
  return data.messages?.[0]?.id || "";
}

/**
 * Mark a message as read (blue ticks)
 */
export async function markAsRead(waMessageId: string): Promise<void> {
  const phoneNumberId = getPhoneNumberId();
  const accessToken = getAccessToken();

  await fetch(`${GRAPH_API_URL}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      status: "read",
      message_id: waMessageId,
    }),
  });
}

/**
 * Check if the 24-hour messaging window is still open
 */
export function isWindowOpen(lastClientMessageAt: Date | null): boolean {
  if (!lastClientMessageAt) return false;
  const elapsed = Date.now() - lastClientMessageAt.getTime();
  return elapsed < 24 * 60 * 60 * 1000; // 24 hours in ms
}
