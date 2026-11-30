import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import type { WhatsAppTemplate } from "@/types/db";

export async function GET() {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const templates = await query<WhatsAppTemplate>(
    `SELECT * FROM "WhatsAppTemplate" ORDER BY "createdAt" DESC`
  );

  return NextResponse.json(templates);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const { name, displayName, category, language, bodyText } = body;

  if (!name || !displayName || !category || !bodyText) {
    return NextResponse.json({ error: "name, displayName, category, bodyText are required" }, { status: 400 });
  }

  const existing = await queryOne<{ id: string }>(
    `SELECT "id" FROM "WhatsAppTemplate" WHERE "name" = $1`,
    [name]
  );
  if (existing) return NextResponse.json({ error: "Template name already exists" }, { status: 409 });

  const template = await queryOne<WhatsAppTemplate>(
    `INSERT INTO "WhatsAppTemplate" ("name", "displayName", "category", "language", "bodyText")
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [name, displayName, category, language || "en", bodyText]
  );

  return NextResponse.json(template, { status: 201 });
}
