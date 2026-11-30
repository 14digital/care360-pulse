import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { query } from "@/lib/db";
import type { WhatsAppTemplate } from "@/types/db";

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const templates = await query<WhatsAppTemplate>(
    `SELECT * FROM "WhatsAppTemplate"
     WHERE "isActive" = TRUE AND "status" = 'APPROVED'
     ORDER BY "displayName" ASC`
  );

  return NextResponse.json(templates);
}
