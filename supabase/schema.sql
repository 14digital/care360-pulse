-- ============================================================================
-- Assisted Pulse — Supabase PostgreSQL Schema
-- Run this entire script in the Supabase SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- Enums
-- ============================================================================

DO $$ BEGIN
  CREATE TYPE "Role" AS ENUM ('ADMIN', 'SALES_PERSON');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ConversationStatus" AS ENUM (
    'ACTIVE',
    'ASSIGNED',
    'HUMAN_TAKEOVER',
    'CLOSED',
    'UNASSIGNED_QUEUE'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "LeadStatus" AS ENUM (
    'NEW',
    'HOT',
    'COLD',
    'FOLLOW_UP',
    'CONVERTED',
    'LOST'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "MessageSenderType" AS ENUM (
    'CLIENT',
    'AI_BOT',
    'SALES_PERSON',
    'SYSTEM'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "MessageStatus" AS ENUM (
    'PENDING',
    'SENT',
    'DELIVERED',
    'READ',
    'FAILED'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================================
-- Trigger helper for automatic updatedAt timestamps
-- ============================================================================

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW."updatedAt" = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- Tables
-- ============================================================================

CREATE TABLE IF NOT EXISTS "User" (
  "id"           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  "name"         TEXT NOT NULL,
  "email"        TEXT NOT NULL UNIQUE,
  "passwordHash" TEXT NOT NULL,
  "role"         "Role" NOT NULL DEFAULT 'SALES_PERSON',
  "isActive"     BOOLEAN NOT NULL DEFAULT TRUE,
  "rrSequence"   INTEGER NOT NULL DEFAULT 0,
  "createdAt"    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "lastLoginAt"  TIMESTAMPTZ
);

-- Set for accounts created by "Open in Pulse" single sign-on from Care360.
-- Holds Care360's encrypted user id (same value /non-auth/users-all returns).
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "care360UserId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "User_care360UserId_key" ON "User" ("care360UserId");

-- Single-use guard for Care360 SSO tokens (each token's jti may be redeemed once).
CREATE TABLE IF NOT EXISTS "Care360SsoToken" (
  "jti"       TEXT PRIMARY KEY,
  "usedAt"    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "expiresAt" TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS "User_role_isActive_idx" ON "User" ("role", "isActive");

DROP TRIGGER IF EXISTS "User_updatedAt_trigger" ON "User";
CREATE TRIGGER "User_updatedAt_trigger"
BEFORE UPDATE ON "User"
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "WhatsAppConfig" (
  "id"             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  "phoneNumberId"  TEXT NOT NULL UNIQUE,
  "wabaId"         TEXT NOT NULL,
  "accessTokenEnc" TEXT NOT NULL,
  "displayName"    TEXT NOT NULL,
  "displayPhone"   TEXT NOT NULL,
  "isActive"       BOOLEAN NOT NULL DEFAULT TRUE,
  "aiSystemPrompt" TEXT NOT NULL,
  "aiModel"        TEXT NOT NULL DEFAULT 'gemini-3.6-flash',
  "aiEnabled"      BOOLEAN NOT NULL DEFAULT TRUE,
  "rrPointer"      INTEGER NOT NULL DEFAULT 0,
  "createdAt"      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS "WhatsAppConfig_updatedAt_trigger" ON "WhatsAppConfig";
CREATE TRIGGER "WhatsAppConfig_updatedAt_trigger"
BEFORE UPDATE ON "WhatsAppConfig"
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "Conversation" (
  "id"                  TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  "clientWaNumber"      TEXT NOT NULL,
  "clientName"          TEXT,
  "status"              "ConversationStatus" NOT NULL DEFAULT 'ACTIVE',
  "leadStatus"          "LeadStatus" NOT NULL DEFAULT 'NEW',
  "assignedToId"        TEXT REFERENCES "User"("id") ON DELETE SET NULL,
  "assignedAt"          TIMESTAMPTZ,
  "aiEnabled"           BOOLEAN NOT NULL DEFAULT TRUE,
  "needsHumanAt"        TIMESTAMPTZ,
  "needsHumanReason"    TEXT,
  "lastClientMessageAt" TIMESTAMPTZ,
  "internalNotes"       TEXT,
  "createdAt"           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Owner picked from live Care360 users (/non-auth/users-all). Separate from
-- "assignedToId", which routes the conversation to a local sales inbox.
ALTER TABLE "Conversation" ADD COLUMN IF NOT EXISTS "care360AssigneeId"   TEXT;
ALTER TABLE "Conversation" ADD COLUMN IF NOT EXISTS "care360AssigneeName" TEXT;
ALTER TABLE "Conversation" ADD COLUMN IF NOT EXISTS "care360AssignedAt"   TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS "Conversation_clientWaNumber_idx" ON "Conversation" ("clientWaNumber");
CREATE INDEX IF NOT EXISTS "Conversation_assignedToId_idx" ON "Conversation" ("assignedToId");
CREATE INDEX IF NOT EXISTS "Conversation_status_idx" ON "Conversation" ("status");
CREATE INDEX IF NOT EXISTS "Conversation_lastClientMessageAt_idx" ON "Conversation" ("lastClientMessageAt");

DROP TRIGGER IF EXISTS "Conversation_updatedAt_trigger" ON "Conversation";
CREATE TRIGGER "Conversation_updatedAt_trigger"
BEFORE UPDATE ON "Conversation"
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "Message" (
  "id"             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  "conversationId" TEXT NOT NULL REFERENCES "Conversation"("id") ON DELETE CASCADE,
  "direction"      TEXT NOT NULL,
  "senderType"     "MessageSenderType" NOT NULL,
  "sentById"       TEXT REFERENCES "User"("id") ON DELETE SET NULL,
  "content"        TEXT NOT NULL,
  "mediaUrl"       TEXT,
  "mediaType"      TEXT,
  "transcript"     TEXT,
  "mediaMimeType"  TEXT,
  "mediaBytes"     INTEGER,
  "isTemplate"     BOOLEAN NOT NULL DEFAULT FALSE,
  "templateName"   TEXT,
  "templateParams" JSONB,
  "waMessageId"    TEXT UNIQUE,
  "status"         "MessageStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt"      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "Message_conversationId_createdAt_idx" ON "Message" ("conversationId", "createdAt");
CREATE INDEX IF NOT EXISTS "Message_waMessageId_idx" ON "Message" ("waMessageId");

DROP TRIGGER IF EXISTS "Message_updatedAt_trigger" ON "Message";
CREATE TRIGGER "Message_updatedAt_trigger"
BEFORE UPDATE ON "Message"
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "AssignmentLog" (
  "id"             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  "conversationId" TEXT NOT NULL REFERENCES "Conversation"("id") ON DELETE CASCADE,
  "assignedToId"   TEXT REFERENCES "User"("id") ON DELETE SET NULL,
  "method"         TEXT NOT NULL,
  "assignedById"   TEXT,
  "notes"          TEXT,
  "createdAt"      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "WhatsAppTemplate" (
  "id"          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  "name"        TEXT NOT NULL UNIQUE,
  "displayName" TEXT NOT NULL,
  "category"    TEXT NOT NULL,
  "language"    TEXT NOT NULL DEFAULT 'en',
  "bodyText"    TEXT NOT NULL,
  "variables"   JSONB,
  "status"      TEXT NOT NULL DEFAULT 'APPROVED',
  "isActive"    BOOLEAN NOT NULL DEFAULT TRUE,
  "createdAt"   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "Notification" (
  "id"             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  "userId"         TEXT NOT NULL,
  "title"          TEXT NOT NULL,
  "body"           TEXT NOT NULL,
  "type"           TEXT NOT NULL,
  "conversationId" TEXT,
  "isRead"         BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt"      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "Notification_userId_isRead_idx" ON "Notification" ("userId", "isRead");

-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "PushSubscription" (
  "id"        TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  "userId"    TEXT NOT NULL,
  "endpoint"  TEXT NOT NULL UNIQUE,
  "p256dh"    TEXT NOT NULL,
  "auth"      TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "PushSubscription_userId_idx" ON "PushSubscription" ("userId");

-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "ApplicantProfile" (
  "id"                 TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  "waNumber"           TEXT NOT NULL UNIQUE,
  "formData"           JSONB NOT NULL DEFAULT '{}'::JSONB,
  "formComplete"       BOOLEAN NOT NULL DEFAULT FALSE,
  "niNumberNorm"       TEXT,
  "emailNorm"          TEXT,
  "care360ApplicantId" TEXT,
  "care360SubmittedAt" TIMESTAMPTZ,
  "submitInFlightAt"   TIMESTAMPTZ,
  "lastSubmitError"    TEXT,
  "createdAt"          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "ApplicantProfile_waNumber_idx" ON "ApplicantProfile" ("waNumber");
CREATE INDEX IF NOT EXISTS "ApplicantProfile_niNumberNorm_idx" ON "ApplicantProfile" ("niNumberNorm");
CREATE INDEX IF NOT EXISTS "ApplicantProfile_emailNorm_idx" ON "ApplicantProfile" ("emailNorm");

DROP TRIGGER IF EXISTS "ApplicantProfile_updatedAt_trigger" ON "ApplicantProfile";
CREATE TRIGGER "ApplicantProfile_updatedAt_trigger"
BEFORE UPDATE ON "ApplicantProfile"
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "Care360Branch" (
  "branchId"  TEXT PRIMARY KEY,
  "name"      TEXT NOT NULL,
  "slug"      TEXT,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS "Care360Branch_updatedAt_trigger" ON "Care360Branch";
CREATE TRIGGER "Care360Branch_updatedAt_trigger"
BEFORE UPDATE ON "Care360Branch"
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "Care360Lookup" (
  "id"        TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  "type"      TEXT NOT NULL,
  "refId"     TEXT NOT NULL,
  "name"      TEXT NOT NULL,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE ("type", "refId")
);

CREATE INDEX IF NOT EXISTS "Care360Lookup_type_idx" ON "Care360Lookup" ("type");

DROP TRIGGER IF EXISTS "Care360Lookup_updatedAt_trigger" ON "Care360Lookup";
CREATE TRIGGER "Care360Lookup_updatedAt_trigger"
BEFORE UPDATE ON "Care360Lookup"
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- Default Admin Seed (email: admin@assistedpulse.app / password: admin123)
-- Change this password immediately after first login.
-- ============================================================================

INSERT INTO "User" ("name", "email", "passwordHash", "role", "isActive", "rrSequence")
VALUES (
  'Admin',
  'admin@assistedpulse.app',
  crypt('admin123', gen_salt('bf', 12)),
  'ADMIN',
  TRUE,
  0
)
ON CONFLICT ("email") DO NOTHING;
