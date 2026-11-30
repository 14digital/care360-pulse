import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { execute } from "@/lib/db";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { endpoint, p256dh, auth: authKey } = body;

  if (!endpoint || !p256dh || !authKey) {
    return NextResponse.json({ error: "endpoint, p256dh, auth required" }, { status: 400 });
  }

  await execute(
    `INSERT INTO "PushSubscription" ("userId", "endpoint", "p256dh", "auth")
     VALUES ($1, $2, $3, $4)
     ON CONFLICT ("endpoint") DO UPDATE
     SET "userId" = EXCLUDED."userId", "p256dh" = EXCLUDED."p256dh", "auth" = EXCLUDED."auth"`,
    [session.user.id, endpoint, p256dh, authKey]
  );

  return NextResponse.json({ success: true });
}
