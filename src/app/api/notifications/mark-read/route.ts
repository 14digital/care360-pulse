import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { execute } from "@/lib/db";

export async function PATCH(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Optional `id` in body marks a single notification read; otherwise mark all.
  let id: string | undefined;
  try {
    const body = await req.json();
    id = typeof body?.id === "string" ? body.id : undefined;
  } catch {
    // No body — fall through to mark-all.
  }

  if (id) {
    await execute(
      `UPDATE "Notification" SET "isRead" = TRUE WHERE "userId" = $1 AND "isRead" = FALSE AND "id" = $2`,
      [session.user.id, id]
    );
  } else {
    await execute(
      `UPDATE "Notification" SET "isRead" = TRUE WHERE "userId" = $1 AND "isRead" = FALSE`,
      [session.user.id]
    );
  }

  return NextResponse.json({ success: true });
}
