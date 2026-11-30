import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { query } from "@/lib/db";
import type { Conversation, Message } from "@/types/db";

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  type Row = Conversation & { lastMessage: Message | null };

  const rows = await query<Row>(
    `SELECT c.*,
            (
              SELECT row_to_json(m.*)
              FROM "Message" m
              WHERE m."conversationId" = c."id"
              ORDER BY m."createdAt" DESC
              LIMIT 1
            ) AS "lastMessage"
     FROM "Conversation" c
     WHERE c."assignedToId" = $1
     ORDER BY c."updatedAt" DESC`,
    [session.user.id as string]
  );

  const conversations = rows.map(({ lastMessage, ...conv }) => ({
    ...conv,
    messages: lastMessage ? [lastMessage] : [],
  }));

  return NextResponse.json(conversations);
}
