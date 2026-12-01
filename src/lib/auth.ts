import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { queryOne, execute } from "@/lib/db";
import type { User } from "@/types/db";
import bcrypt from "bcryptjs";
import { authConfig } from "@/lib/auth.config";
import {
  findOrCreateCare360User,
  verifyCare360Credentials,
  verifyCare360SsoToken,
} from "@/lib/care360-sso";

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      id: "credentials",
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = typeof credentials?.email === "string" ? credentials.email.trim() : "";
        const password = typeof credentials?.password === "string" ? credentials.password : "";
        if (!email || !password) return null;

        // 1) Pulse's own accounts (admins, sales persons created in Team Management).
        const user = await queryOne<User>(
          `SELECT * FROM "User" WHERE lower("email") = lower($1)`,
          [email]
        );

        if (user && user.isActive && (await bcrypt.compare(password, user.passwordHash))) {
          await execute(`UPDATE "User" SET "lastLoginAt" = NOW() WHERE "id" = $1`, [user.id]);
          return { id: user.id, email: user.email, name: user.name, role: user.role };
        }

        // 2) Care360 staff: check the credentials with live Care360 and sign in to
        //    the linked Pulse account (created on first login). Accounts are matched
        //    by Care360 user id, never by email.
        try {
          const identity = await verifyCare360Credentials(email, password);
          if (!identity) return null;
          const linked = await findOrCreateCare360User(identity);
          if (!linked.isActive) return null;
          return { id: linked.id, email: linked.email, name: linked.name, role: linked.role };
        } catch (err) {
          console.warn("[auth] Care360 login check failed:", err instanceof Error ? err.message : err);
          return null;
        }
      },
    }),
    // "Open in Pulse" from Care360 — see src/lib/care360-sso.ts
    Credentials({
      id: "care360-sso",
      name: "Care360",
      credentials: {
        token: { label: "Token", type: "text" },
      },
      async authorize(credentials) {
        const token = credentials?.token;
        if (typeof token !== "string" || !token) return null;

        try {
          const claims = await verifyCare360SsoToken(token);
          const user = await findOrCreateCare360User(claims);
          if (!user.isActive) return null;
          return { id: user.id, email: user.email, name: user.name, role: user.role };
        } catch (err) {
          console.warn("[care360-sso] rejected:", err instanceof Error ? err.message : err);
          return null;
        }
      },
    }),
  ],
});
