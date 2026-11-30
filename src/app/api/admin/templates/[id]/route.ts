import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { queryOne, execute } from "@/lib/db";
import type { WhatsAppTemplate } from "@/types/db";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const body = await req.json();
  const { displayName, category, bodyText, isActive } = body;

  const sets: string[] = [];
  const values: unknown[] = [id];

  if (displayName !== undefined) {
    values.push(displayName);
    sets.push(`"displayName" = $${values.length}`);
  }
  if (category !== undefined) {
    values.push(category);
    sets.push(`"category" = $${values.length}`);
  }
  if (bodyText !== undefined) {
    values.push(bodyText);
    sets.push(`"bodyText" = $${values.length}`);
  }
  if (isActive !== undefined) {
    values.push(isActive);
    sets.push(`"isActive" = $${values.length}`);
  }

  if (sets.length === 0) {
    const existing = await queryOne<WhatsAppTemplate>(
      `SELECT * FROM "WhatsAppTemplate" WHERE "id" = $1`,
      [id]
    );
    return NextResponse.json(existing);
  }

  const template = await queryOne<WhatsAppTemplate>(
    `UPDATE "WhatsAppTemplate" SET ${sets.join(", ")} WHERE "id" = $1 RETURNING *`,
    values
  );

  return NextResponse.json(template);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  await execute(`DELETE FROM "WhatsAppTemplate" WHERE "id" = $1`, [id]);

  return NextResponse.json({ success: true });
}
