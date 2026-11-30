import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { queryOne, withTransaction } from "@/lib/db";
import bcrypt from "bcryptjs";
import crypto from "crypto";

// DELETE — permanently remove a sales person
// Conversations move to UNASSIGNED_QUEUE; messages/logs keep history with null userId
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  try {
    // Verify target is a SALES_PERSON (not an admin)
    const target = await queryOne<{ id: string; role: string }>(
      `SELECT "id", "role" FROM "User" WHERE "id" = $1`,
      [id]
    );
    if (!target || target.role !== "SALES_PERSON") {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    await withTransaction(async (client) => {
      // 1. Move their assigned conversations to unassigned queue
      await client.query(
        `UPDATE "Conversation"
         SET "assignedToId" = NULL, "assignedAt" = NULL, "status" = 'UNASSIGNED_QUEUE'
         WHERE "assignedToId" = $1`,
        [id]
      );
      // 2. Null out assignment history references (keep logs for audit)
      await client.query(
        `UPDATE "AssignmentLog" SET "assignedToId" = NULL WHERE "assignedToId" = $1`,
        [id]
      );
      // 3. Null out message sender references (messages stay in history)
      await client.query(
        `UPDATE "Message" SET "sentById" = NULL WHERE "sentById" = $1`,
        [id]
      );
      // 4. Delete their notifications and push subscriptions
      await client.query(`DELETE FROM "Notification" WHERE "userId" = $1`, [id]);
      await client.query(`DELETE FROM "PushSubscription" WHERE "userId" = $1`, [id]);
      // 5. Delete the user
      await client.query(`DELETE FROM "User" WHERE "id" = $1`, [id]);
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Delete user error:", err);
    return NextResponse.json({ error: "Could not delete user" }, { status: 500 });
  }
}

// PATCH — update sales person (activate/deactivate, reset password)
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  try {
    const body = await req.json();
    const sets: string[] = [];
    const values: unknown[] = [id];
    let newPassword: string | undefined;

    if (typeof body.isActive === "boolean") {
      values.push(body.isActive);
      sets.push(`"isActive" = $${values.length}`);
    }

    if (body.resetPassword === true) {
      newPassword = crypto.randomBytes(6).toString("hex");
      const hash = await bcrypt.hash(newPassword, 12);
      values.push(hash);
      sets.push(`"passwordHash" = $${values.length}`);
    }

    if (body.name) {
      values.push(body.name);
      sets.push(`"name" = $${values.length}`);
    }

    if (sets.length === 0) {
      const existing = await queryOne<{ id: string; name: string; email: string; isActive: boolean }>(
        `SELECT "id", "name", "email", "isActive" FROM "User" WHERE "id" = $1`,
        [id]
      );
      if (!existing) return NextResponse.json({ error: "User not found" }, { status: 404 });
      return NextResponse.json(existing);
    }

    const user = await queryOne<{ id: string; name: string; email: string; isActive: boolean }>(
      `UPDATE "User" SET ${sets.join(", ")} WHERE "id" = $1 RETURNING "id", "name", "email", "isActive"`,
      values
    );

    if (!user) {
      return NextResponse.json({ error: "User not found or update failed" }, { status: 404 });
    }

    return NextResponse.json({ ...user, ...(newPassword ? { generatedPassword: newPassword } : {}) });
  } catch (err) {
    console.error("Update user error:", err);
    return NextResponse.json({ error: "User not found or update failed" }, { status: 404 });
  }
}
