import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import type { WhatsAppConfig } from "@/types/db";

export async function GET() {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const config = await queryOne<
    Pick<
      WhatsAppConfig,
      "id" | "displayName" | "displayPhone" | "aiSystemPrompt" | "aiModel" | "aiEnabled"
    >
  >(
    `SELECT "id", "displayName", "displayPhone", "aiSystemPrompt", "aiModel", "aiEnabled"
     FROM "WhatsAppConfig"
     WHERE "isActive" = TRUE
     LIMIT 1`
  );

  if (!config) return NextResponse.json({ error: "No config found" }, { status: 404 });

  return NextResponse.json(config);
}

export async function PATCH(req: NextRequest) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const { aiSystemPrompt, aiModel, aiEnabled } = body;

  const config = await queryOne<{ id: string }>(
    `SELECT "id" FROM "WhatsAppConfig" WHERE "isActive" = TRUE LIMIT 1`
  );
  if (!config) return NextResponse.json({ error: "No config found" }, { status: 404 });

  const sets: string[] = [];
  const params: unknown[] = [config.id];

  if (aiSystemPrompt !== undefined) {
    params.push(aiSystemPrompt);
    sets.push(`"aiSystemPrompt" = $${params.length}`);
  }
  if (aiModel !== undefined) {
    params.push(aiModel);
    sets.push(`"aiModel" = $${params.length}`);
  }
  if (aiEnabled !== undefined) {
    params.push(aiEnabled);
    sets.push(`"aiEnabled" = $${params.length}`);
  }

  if (sets.length === 0) {
    const current = await queryOne<WhatsAppConfig>(
      `SELECT * FROM "WhatsAppConfig" WHERE "id" = $1`,
      [config.id]
    );
    return NextResponse.json(current);
  }

  const updated = await queryOne<WhatsAppConfig>(
    `UPDATE "WhatsAppConfig" SET ${sets.join(", ")} WHERE "id" = $1 RETURNING *`,
    params
  );

  return NextResponse.json(updated);
}
