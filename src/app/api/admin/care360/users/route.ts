import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getCare360Users } from "@/lib/care360";

// GET /api/admin/care360/users[?fresh=1] — assignable users from live Care360.
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const fresh = req.nextUrl.searchParams.get("fresh") === "1";
    const users = await getCare360Users(fresh);
    return NextResponse.json({ users });
  } catch (err) {
    console.error("[care360/users] failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not load Care360 users" },
      { status: 502 }
    );
  }
}
