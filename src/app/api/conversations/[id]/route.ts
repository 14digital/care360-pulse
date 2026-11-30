import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import type { Conversation, Message } from "@/types/db";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const role = (session.user as { role: string }).role;

  const conversation = await queryOne<Conversation & { assignedToName: string | null }>(
    `SELECT c.*, u."name" AS "assignedToName"
     FROM "Conversation" c
     LEFT JOIN "User" u ON u."id" = c."assignedToId"
     WHERE c."id" = $1`,
    [id]
  );

  if (!conversation) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Sales person can only see their own conversations
  if (role === "SALES_PERSON" && conversation.assignedToId !== session.user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [messages, profile] = await Promise.all([
    query<Message>(
      `SELECT * FROM "Message" WHERE "conversationId" = $1 ORDER BY "createdAt" ASC`,
      [id]
    ),
    queryOne<{
      formData: unknown;
      formComplete: boolean;
      care360ApplicantId: string | null;
      care360SubmittedAt: Date | null;
      lastSubmitError: string | null;
    }>(
      `SELECT "formData", "formComplete", "care360ApplicantId", "care360SubmittedAt", "lastSubmitError"
       FROM "ApplicantProfile"
       WHERE "waNumber" = $1`,
      [conversation.clientWaNumber]
    ),
  ]);

  const { assignedToName, ...conv } = conversation;

  return NextResponse.json({
    ...conv,
    assignedTo:
      conv.assignedToId && assignedToName
        ? { id: conv.assignedToId, name: assignedToName }
        : null,
    messages,
    applicantProfile: profile,
  });
}
