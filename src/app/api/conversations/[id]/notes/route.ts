import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { queryOne, execute } from "@/lib/db";
import { z } from "zod";

const schema = z.object({ notes: z.string() });

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = schema.safeParse(await req.json().catch(() => ({})));
  if (!body.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });

  const conversation = await queryOne<{ id: string; assignedToId: string | null }>(
    `SELECT "id", "assignedToId" FROM "Conversation" WHERE "id" = $1`,
    [id]
  );
  if (!conversation) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const role = (session.user as { role: string }).role;
  if (role === "SALES_PERSON" && conversation.assignedToId !== session.user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await execute(
    `UPDATE "Conversation" SET "internalNotes" = $2 WHERE "id" = $1`,
    [id, body.data.notes]
  );

  return NextResponse.json({ success: true });
}
