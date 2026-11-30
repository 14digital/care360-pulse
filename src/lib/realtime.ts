// Server-side Supabase Realtime Broadcast helper.
// Uses Supabase Realtime's HTTP Broadcast API so serverless routes do not need
// to open a WebSocket connection just to publish an event.

export async function broadcastEvent(
  topic: string,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    return;
  }

  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
      body: JSON.stringify({
        messages: [
          {
            topic,
            event,
            payload,
          },
        ],
      }),
    });

    if (!res.ok) {
      console.warn(
        `[realtime] Broadcast failed (${res.status}) for ${topic}:${event}`
      );
    }
  } catch (err) {
    console.warn(`[realtime] Broadcast error for ${topic}:${event}:`, err);
  }
}
