import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { query } from "@/lib/db";
import { z } from "zod";
import { createSalesPerson, UserExistsError } from "@/lib/users";

const createUserSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  email: z.string().email("Invalid email address"),
});

// GET — list all sales persons
export async function GET() {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rows = await query<{
    id: string;
    name: string;
    email: string;
    isActive: boolean;
    rrSequence: number;
    createdAt: Date;
    lastLoginAt: Date | null;
    assignedCount: string;
  }>(
    `SELECT u."id", u."name", u."email", u."isActive", u."rrSequence", u."createdAt", u."lastLoginAt",
            COUNT(c."id")::text AS "assignedCount"
     FROM "User" u
     LEFT JOIN "Conversation" c ON c."assignedToId" = u."id"
     WHERE u."role" = 'SALES_PERSON'
     GROUP BY u."id"
     ORDER BY u."createdAt" DESC`
  );

  const users = rows.map(({ assignedCount, ...u }) => ({
    ...u,
    _count: { assignedConversations: Number(assignedCount) },
  }));

  return NextResponse.json(users);
}

// POST — create new sales person
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const data = createUserSchema.parse(body);
    const user = await createSalesPerson(data);
    return NextResponse.json(user, { status: 201 });
  } catch (err) {
    if (err instanceof UserExistsError) {
      return NextResponse.json({ error: "Email already exists" }, { status: 409 });
    }
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0].message }, { status: 400 });
    }
    console.error("Create user error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
