import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import type { Notification } from "@/types/db";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [notifications, unreadRow] = await Promise.all([
    query<Notification>(
      `SELECT * FROM "Notification"
       WHERE "userId" = $1
       ORDER BY "createdAt" DESC
       LIMIT 50`,
      [session.user.id]
    ),
    queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS "count" FROM "Notification"
       WHERE "userId" = $1 AND "isRead" = FALSE`,
      [session.user.id]
    ),
  ]);

  return NextResponse.json({
    notifications,
    unreadCount: Number(unreadRow?.count ?? 0),
  });
}
