import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { queryOne, execute } from "@/lib/db";
import type { User } from "@/types/db";
import bcrypt from "bcryptjs";
import { authConfig } from "@/lib/auth.config";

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
        if (!credentials?.email || !credentials?.password) return null;

        const user = await queryOne<User>(
          `SELECT * FROM "User" WHERE "email" = $1`,
          [credentials.email as string]
        );

        if (!user || !user.isActive) return null;

        const isValid = await bcrypt.compare(
          credentials.password as string,
          user.passwordHash
        );

        if (!isValid) return null;

        await execute(
          `UPDATE "User" SET "lastLoginAt" = NOW() WHERE "id" = $1`,
          [user.id]
        );

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        };
      },
    })
  ],
});
