import webpush from "web-push";
import { query, execute } from "./db";
import type { PushSubscription } from "@/types/db";

webpush.setVapidDetails(
  process.env.VAPID_EMAIL || "mailto:admin@assistedpulse.app",
  process.env.VAPID_PUBLIC_KEY || "",
  process.env.VAPID_PRIVATE_KEY || ""
);

export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; url?: string }
): Promise<void> {
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return;

  const subscriptions = await query<PushSubscription>(
    `SELECT * FROM "PushSubscription" WHERE "userId" = $1`,
    [userId]
  );

  if (subscriptions.length === 0) return;

  const expiredIds: string[] = [];

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(payload)
        );
      } catch (err: unknown) {
        if (err && typeof err === "object" && "statusCode" in err && (err as { statusCode: number }).statusCode === 410) {
          expiredIds.push(sub.id);
        }
      }
    })
  );

  if (expiredIds.length > 0) {
    await execute(
      `DELETE FROM "PushSubscription" WHERE "id" = ANY($1::text[])`,
      [expiredIds]
    );
  }
}
