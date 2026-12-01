import crypto from "crypto";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { execute, query, queryOne } from "@/lib/db";
import type { User } from "@/types/db";

/**
 * "Open in Pulse" single sign-on from Care360.
 *
 * Care360 signs a short-lived HS256 JWT for its logged-in user with the shared
 * CARE360_SSO_SECRET and opens /sso?token=… here. We verify it, burn its jti so
 * it can't be replayed, then find-or-create the linked local account.
 */

export const SSO_ISSUER = "care360";
export const SSO_AUDIENCE = "care360-pulse";
const MAX_AGE_SECONDS = 120; // Care360 issues 60s tokens; allow a little clock skew.

export interface Care360SsoClaims {
  sub: string; // Care360 encrypted user id (same as /non-auth/users-all `id`)
  name: string;
  email?: string;
  role?: string; // Care360 role slug, e.g. "super_admin", "recruitment_officer"
  jti: string;
  exp: number;
}

function getSecret(): string {
  const secret = process.env.CARE360_SSO_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("CARE360_SSO_SECRET is missing or too short (needs 32+ characters).");
  }
  return secret;
}

export async function verifyCare360SsoToken(token: string): Promise<Care360SsoClaims> {
  const claims = jwt.verify(token, getSecret(), {
    algorithms: ["HS256"],
    issuer: SSO_ISSUER,
    audience: SSO_AUDIENCE,
    maxAge: MAX_AGE_SECONDS,
  }) as Partial<Care360SsoClaims>;

  if (!claims.sub || !claims.name || !claims.jti || !claims.exp) {
    throw new Error("SSO token is missing required claims");
  }

  // Single use: the insert fails if this jti was already redeemed.
  const inserted = await execute(
    `INSERT INTO "Care360SsoToken" ("jti", "expiresAt")
     VALUES ($1, to_timestamp($2))
     ON CONFLICT ("jti") DO NOTHING`,
    [claims.jti, claims.exp]
  );
  if (inserted === 0) {
    throw new Error("SSO token has already been used");
  }
  // Housekeeping: old jtis are useless once their token has expired.
  await execute(`DELETE FROM "Care360SsoToken" WHERE "expiresAt" < NOW() - INTERVAL '1 day'`);

  return claims as Care360SsoClaims;
}

/**
 * Find the local account linked to this Care360 user, creating it on first visit.
 * Accounts are matched ONLY by Care360 id — never by email — so a Care360 user can
 * never take over an existing local account that happens to share an address.
 */
export interface Care360Identity {
  sub: string; // Care360 encrypted user id
  name: string;
  email?: string | null;
  role?: string | null;
}

export async function findOrCreateCare360User(claims: Care360Identity): Promise<User> {
  const role = claims.role === "super_admin" ? "ADMIN" : "SALES_PERSON";
  const name = claims.name.trim();

  const existing = await queryOne<User>(
    `SELECT * FROM "User" WHERE "care360UserId" = $1`,
    [claims.sub]
  );

  if (existing) {
    // Keep the display name in step with Care360. Role is only ever raised to
    // ADMIN here, never lowered, so a local admin can't be demoted by SSO.
    await execute(
      `UPDATE "User"
         SET "name" = $2,
             "role" = CASE WHEN $3 = 'ADMIN' THEN 'ADMIN'::"Role" ELSE "role" END,
             "lastLoginAt" = NOW()
       WHERE "id" = $1`,
      [existing.id, name, role]
    );
    await linkAssignedConversations(existing.id, claims.sub);
    return { ...existing, name, role: role === "ADMIN" ? "ADMIN" : existing.role };
  }

  // Email must be unique locally. Use Care360's when free, otherwise a stable
  // placeholder tied to the Care360 id.
  const preferredEmail = claims.email?.trim().toLowerCase();
  const emailTaken = preferredEmail
    ? await queryOne<{ id: string }>(`SELECT "id" FROM "User" WHERE lower("email") = $1`, [preferredEmail])
    : null;
  const email =
    preferredEmail && !emailTaken ? preferredEmail : `${claims.sub}@sso.care360.local`;

  // SSO accounts never log in with a password; store an unguessable hash anyway
  // because the column is NOT NULL.
  const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);

  const created = await queryOne<User>(
    `INSERT INTO "User" ("name", "email", "passwordHash", "role", "isActive", "care360UserId", "lastLoginAt")
     VALUES ($1, $2, $3, $4::"Role", TRUE, $5, NOW())
     RETURNING *`,
    [name, email, passwordHash, role, claims.sub]
  );
  if (!created) throw new Error("Could not create the Pulse account");

  await linkAssignedConversations(created.id, claims.sub);
  return created;
}

/**
 * Conversations an admin assigned to this Care360 user before they ever opened
 * Pulse have no local owner yet — hand them to the account now.
 */
async function linkAssignedConversations(userId: string, care360UserId: string) {
  const rows = await query<{ id: string }>(
    `UPDATE "Conversation"
        SET "assignedToId" = $1,
            "assignedAt" = COALESCE("care360AssignedAt", NOW()),
            "status" = CASE WHEN "status" = 'CLOSED' THEN "status" ELSE 'ASSIGNED'::"ConversationStatus" END
      WHERE "care360AssigneeId" = $2
        AND ("assignedToId" IS NULL OR "assignedToId" <> $1)
      RETURNING "id"`,
    [userId, care360UserId]
  );
  if (rows.length > 0) {
    console.log(`[care360-sso] Linked ${rows.length} conversation(s) to user ${userId}`);
  }
}

/** Local account linked to a Care360 user id, if they have opened Pulse before. */
export async function findLinkedUser(care360UserId: string) {
  return queryOne<{ id: string; isActive: boolean }>(
    `SELECT "id", "isActive" FROM "User" WHERE "care360UserId" = $1`,
    [care360UserId]
  );
}

/**
 * Check an email/password against LIVE Care360's existing login endpoint
 * (POST /api/v1/generate-token → AuthController@appLogin). Returns the Care360
 * identity on success, or null when Care360 rejects the credentials.
 *
 * Note: Care360 issues a Sanctum token on every successful call; Pulse never
 * stores or uses it.
 */
export async function verifyCare360Credentials(
  email: string,
  password: string
): Promise<Care360Identity | null> {
  const base = (process.env.CARE360_USERS_API_URL || process.env.CARE360_API_URL || "").replace(/\/$/, "");
  if (!base) throw new Error("CARE360_USERS_API_URL is not set");

  const body = new FormData();
  body.append("email", email);
  body.append("password", password);

  const res = await fetch(`${base}/api/v1/generate-token`, {
    method: "POST",
    headers: { Accept: "application/json" },
    body,
    cache: "no-store",
  });

  const data = (await res.json().catch(() => null)) as {
    status?: boolean;
    user?: { userId?: string; userName?: string; userEmail?: string; userRole?: string };
  } | null;

  if (!res.ok || data?.status !== true || !data.user?.userId) return null;

  const { userId, userName, userEmail, userRole } = data.user;

  // Prefer the "Name (Role)" label Care360's user list uses, so names match the
  // Owner dropdown. Fall back to the bare name if the list is unavailable.
  let name = (userName || userEmail || "Care360 user").trim();
  try {
    const { getCare360Users } = await import("@/lib/care360");
    const listed = (await getCare360Users()).find((u) => u.id === userId);
    if (listed) name = listed.name;
  } catch {
    // Non-fatal — keep the bare name.
  }

  return { sub: userId, name, email: userEmail ?? email, role: userRole ?? null };
}
