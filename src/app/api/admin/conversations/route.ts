import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import type { Conversation, MessageSenderType } from "@/types/db";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const search = searchParams.get("search");
  const page = Math.max(1, parseInt(searchParams.get("page") || "1"));
  const limit = 50;
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (status === "UNASSIGNED_QUEUE") {
    conditions.push(`c."assignedToId" IS NULL AND c."care360AssigneeId" IS NULL AND c."status" <> 'CLOSED'`);
  } else if (status) {
    params.push(status);
    conditions.push(`c."status" = $${params.length}`);
  }

  if (search) {
    params.push(`%${search}%`);
    conditions.push(
      `(c."clientName" ILIKE $${params.length} OR c."clientWaNumber" LIKE $${params.length})`
    );
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  type Row = Conversation & {
    assignedToName: string | null;
    lastMsgContent: string | null;
    lastMsgSenderType: MessageSenderType | null;
    lastMsgCreatedAt: Date | null;
  };

  const listParams = [...params, limit, offset];
  const [rows, countRow] = await Promise.all([
    query<Row>(
      `SELECT c.*,
              u."name" AS "assignedToName",
              m."content" AS "lastMsgContent",
              m."senderType" AS "lastMsgSenderType",
              m."createdAt" AS "lastMsgCreatedAt"
       FROM "Conversation" c
       LEFT JOIN "User" u ON u."id" = c."assignedToId"
       LEFT JOIN LATERAL (
         SELECT "content", "senderType", "createdAt"
         FROM "Message"
         WHERE "conversationId" = c."id"
         ORDER BY "createdAt" DESC
         LIMIT 1
       ) m ON TRUE
       ${whereClause}
       ORDER BY c."updatedAt" DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      listParams
    ),
    queryOne<{ total: string }>(
      `SELECT COUNT(*)::text AS "total" FROM "Conversation" c ${whereClause}`,
      params
    ),
  ]);

  const conversations = rows.map((r) => {
    const {
      assignedToName,
      lastMsgContent,
      lastMsgSenderType,
      lastMsgCreatedAt,
      ...conv
    } = r;
    return {
      ...conv,
      assignedTo:
        conv.assignedToId && assignedToName
          ? { id: conv.assignedToId, name: assignedToName }
          : null,
      messages:
        lastMsgContent !== null && lastMsgSenderType && lastMsgCreatedAt
          ? [
              {
                content: lastMsgContent,
                senderType: lastMsgSenderType,
                createdAt: lastMsgCreatedAt,
              },
            ]
          : [],
    };
  });

  return NextResponse.json({
    conversations,
    total: Number(countRow?.total ?? 0),
    page,
    limit,
  });
}
