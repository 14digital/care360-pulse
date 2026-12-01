import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { execute, queryOne } from "@/lib/db";
import { getCare360Users } from "@/lib/care360";
import { findLinkedUser } from "@/lib/care360-sso";
import { assignConversationManual } from "@/lib/assignment";
import { broadcastEvent } from "@/lib/realtime";

// POST /api/conversations/:id/care360-assignee  { care360UserId: string | null }
//
// Sets (or clears, with null) the Care360 user who owns this applicant. If that
// person already has a Pulse account (they've used "Open in Pulse"), the chat is
// routed to their inbox straight away; otherwise it is linked the first time they
// sign in through Care360 (see linkAssignedConversations).
const schema = z.object({
  care360UserId: z.string().min(1).nullable(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const conversation = await queryOne<{ id: string; assignedToId: string | null; status: string }>(
    `SELECT "id", "assignedToId", "status" FROM "Conversation" WHERE "id" = $1`,
    [id]
  );
  if (!conversation) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  const { care360UserId } = parsed.data;

  // Take the chat out of whoever's inbox currently holds it.
  async function releaseLocalOwner() {
    if (!conversation?.assignedToId) return;
    await execute(
      `UPDATE "Conversation"
          SET "assignedToId" = NULL, "assignedAt" = NULL,
              "status" = CASE WHEN "status" = 'ASSIGNED' THEN 'ACTIVE'::"ConversationStatus" ELSE "status" END
        WHERE "id" = $1`,
      [id]
    );
    await broadcastEvent(`sales-${conversation.assignedToId}`, "conversation_reassigned", {
      conversationId: id,
      message: "This conversation has been reassigned.",
    });
  }

  if (care360UserId === null) {
    await execute(
      `UPDATE "Conversation"
         SET "care360AssigneeId" = NULL, "care360AssigneeName" = NULL, "care360AssignedAt" = NULL
       WHERE "id" = $1`,
      [id]
    );
    await releaseLocalOwner();
    return NextResponse.json({ success: true, assignee: null });
  }

  // Only accept ids Care360 actually returns, and store the name it gives us so the
  // list still reads correctly if Care360 is briefly unreachable later.
  let users;
  try {
    users = await getCare360Users();
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not reach Care360" },
      { status: 502 }
    );
  }
  const user = users.find((u) => u.id === care360UserId);
  if (!user) {
    return NextResponse.json({ error: "Care360 user not found" }, { status: 404 });
  }

  await execute(
    `UPDATE "Conversation"
       SET "care360AssigneeId" = $2, "care360AssigneeName" = $3, "care360AssignedAt" = NOW()
     WHERE "id" = $1`,
    [id, user.id, user.name]
  );

  const linked = await findLinkedUser(user.id);
  if (linked?.isActive) {
    if (conversation.assignedToId !== linked.id) {
      await assignConversationManual(id, linked.id, session.user.id as string, "Assigned via Care360 owner");
    }
  } else {
    // No Pulse account yet — don't leave the chat with the previous owner.
    await releaseLocalOwner();
  }

  return NextResponse.json({
    success: true,
    assignee: { id: user.id, name: user.name },
    routedToInbox: !!linked?.isActive,
  });
}
