import { queryOne } from "@/lib/db";
import bcrypt from "bcryptjs";
import crypto from "crypto";

export interface CreatedUser {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  createdAt: Date;
  generatedPassword: string;
}

export class UserExistsError extends Error {
  code = "EMAIL_EXISTS";
  constructor() {
    super("Email already exists");
  }
}

export async function createSalesPerson(data: {
  name: string;
  email: string;
}): Promise<CreatedUser> {
  const exists = await queryOne<{ id: string }>(
    `SELECT "id" FROM "User" WHERE "email" = $1`,
    [data.email]
  );
  if (exists) throw new UserExistsError();

  const plainPassword = crypto.randomBytes(6).toString("hex");
  const passwordHash = await bcrypt.hash(plainPassword, 12);

  const maxRow = await queryOne<{ maxSeq: number | null }>(
    `SELECT MAX("rrSequence") AS "maxSeq" FROM "User" WHERE "role" = 'SALES_PERSON'`
  );
  const nextSeq = (maxRow?.maxSeq ?? -1) + 1;

  const user = await queryOne<{
    id: string;
    name: string;
    email: string;
    isActive: boolean;
    createdAt: Date;
  }>(
    `INSERT INTO "User" ("name", "email", "passwordHash", "role", "rrSequence")
     VALUES ($1, $2, $3, 'SALES_PERSON', $4)
     RETURNING "id", "name", "email", "isActive", "createdAt"`,
    [data.name, data.email, passwordHash, nextSeq]
  );

  if (!user) throw new Error("Failed to create sales person");

  return { ...user, generatedPassword: plainPassword };
}
