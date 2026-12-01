import { NextRequest, NextResponse, after } from "next/server";
import crypto from "crypto";
import { queryOne, execute } from "@/lib/db";
import type { Conversation, Message, WhatsAppConfig } from "@/types/db";
import { markAsRead, sendTextMessage } from "@/lib/whatsapp";
import { processAIReply } from "@/lib/ai-processor";
import { broadcastEvent } from "@/lib/realtime";
import {
  downloadWhatsAppMedia,
  MediaTooLargeError,
  UnsupportedMediaError,
} from "@/lib/whatsapp-media";
import { extractFromMedia, wrapExtractedText } from "@/lib/media-extract";

// ==========================================
// GET — Meta Webhook Verification
// ==========================================
export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const verifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;

  if (mode === "subscribe" && token === verifyToken) {
    console.log("✅ Webhook verified");
    return new NextResponse(challenge, { status: 200 });
  }

  console.warn("❌ Webhook verification failed");
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

// ==========================================
// POST — Incoming WhatsApp Messages
// ==========================================
export async function POST(req: NextRequest) {
  try {
    // 1. Read raw body for signature verification
    const rawBody = await req.text();

    // 2. Verify X-Hub-Signature-256 (skip in dev if token not set)
    const signature = req.headers.get("x-hub-signature-256");
    const appSecret = process.env.WHATSAPP_APP_SECRET;

    if (appSecret && signature) {
      const expectedSig =
        "sha256=" +
        crypto
          .createHmac("sha256", appSecret)
          .update(rawBody)
          .digest("hex");

      if (signature !== expectedSig) {
        console.warn("❌ Invalid webhook signature");
        return NextResponse.json(
          { error: "Invalid signature" },
          { status: 400 }
        );
      }
    }

    // 3. Parse payload
    const body = JSON.parse(rawBody);

    // Meta sends various types of webhooks — we only care about messages
    const entry = body?.entry?.[0];
    const changes = entry?.changes?.[0];
    const value = changes?.value;

    if (!value) {
      // Status update or other non-message event — acknowledge
      return NextResponse.json({ status: "ok" }, { status: 200 });
    }

    // Handle message status updates (sent, delivered, read)
    if (value.statuses) {
      for (const status of value.statuses) {
        await handleStatusUpdate(status);
      }
      return NextResponse.json({ status: "ok" }, { status: 200 });
    }

    // Handle incoming messages
    const messages = value.messages;
    if (!messages || messages.length === 0) {
      return NextResponse.json({ status: "ok" }, { status: 200 });
    }

    // Process each message (usually just one)
    for (const message of messages) {
      await processIncomingMessage(message, value.contacts);
    }

    // Meta requires fast 200 response
    return NextResponse.json({ status: "ok" }, { status: 200 });
  } catch (error) {
    console.error("Webhook processing error:", error);
    // Still return 200 to prevent Meta from retrying
    return NextResponse.json({ status: "ok" }, { status: 200 });
  }
}

// ==========================================
// Process a single incoming message
// ==========================================
async function processIncomingMessage(
  message: {
    id: string;
    from: string;
    timestamp: string;
    type: string;
    text?: { body: string };
    image?: { id: string; mime_type: string };
    document?: { id: string; mime_type: string; filename: string };
    audio?: { id: string; mime_type: string };
    video?: { id: string; mime_type: string };
  },
  contacts?: { profile?: { name?: string }; wa_id?: string }[]
) {
  const clientWaNumber = message.from; // E.164 without +
  const waMessageId = message.id;
  const contactName = contacts?.[0]?.profile?.name || null;

  // Extract message content based on type
  let content = "";
  let mediaType: string | null = null;
  let mediaUrl: string | null = null;

  switch (message.type) {
    case "text":
      content = message.text?.body || "";
      break;
    case "image":
      content = "[Applicant sent a photo]";
      mediaType = "image";
      mediaUrl = message.image?.id || null;
      break;
    case "document":
      content = `[Applicant sent a document: ${message.document?.filename || "file"}]`;
      mediaType = "document";
      mediaUrl = message.document?.id || null;
      break;
    case "audio":
      content = "[Applicant sent a voice note]";
      mediaType = "audio";
      mediaUrl = message.audio?.id || null;
      break;
    case "video":
      content = "[Applicant sent a video]";
      mediaType = "video";
      mediaUrl = message.video?.id || null;
      break;
    default:
      content = `[Applicant sent a ${message.type} message]`;
  }

  // Voice notes, photos and PDFs are read by Gemini before the AI turn runs, so
  // the intake engine sees their contents as if the applicant had typed them.
  let transcript: string | null = null;
  let mediaMimeType: string | null = null;
  let mediaBytes: number | null = null;
  let mediaNotice: string | null = null;

  if (mediaUrl && (mediaType === "image" || mediaType === "document" || mediaType === "audio")) {
    try {
      const downloaded = await downloadWhatsAppMedia(mediaUrl);
      mediaMimeType = downloaded.mimeType;
      mediaBytes = downloaded.bytes;

      const extracted = await extractFromMedia(downloaded);
      if (extracted.text) {
        transcript = wrapExtractedText(extracted.kind, extracted.text);
      } else {
        mediaNotice =
          mediaType === "audio"
            ? "Sorry, I couldn't make out that voice note. Could you try again, or type your answer?"
            : "Sorry, I couldn't read that clearly. Could you send a sharper photo, or type the details?";
      }
    } catch (err) {
      if (err instanceof MediaTooLargeError) {
        mediaNotice = "That file is too large for me to open. Could you send a smaller one, or type the details?";
      } else if (err instanceof UnsupportedMediaError) {
        mediaNotice = "I can read voice notes, photos and PDF files. Could you send it in one of those, or just type it?";
      } else {
        console.error("[webhook] Media processing failed:", err);
        mediaNotice = "Sorry, I had trouble opening that. Could you type the details instead?";
      }
    }
  } else if (mediaType === "video") {
    mediaNotice = "I can't watch videos, but I can read voice notes, photos and PDFs. Could you send one of those, or type your answer?";
  }

  // Deduplicate by waMessageId
  const existingMessage = await queryOne<{ id: string }>(
    `SELECT "id" FROM "Message" WHERE "waMessageId" = $1`,
    [waMessageId]
  );

  if (existingMessage) {
    console.log(`⏭ Duplicate message skipped: ${waMessageId}`);
    return;
  }

  // Upsert conversation — find existing by clientWaNumber or create new
  let conversation = await queryOne<Conversation>(
    `SELECT * FROM "Conversation"
     WHERE "clientWaNumber" = $1 AND "status" <> 'CLOSED'
     ORDER BY "createdAt" DESC
     LIMIT 1`,
    [clientWaNumber]
  );

  // A closed chat (e.g. the application was submitted) reopens when the applicant
  // writes again, keeping its history and owner instead of starting a fresh,
  // unassigned conversation in the queue.
  if (!conversation) {
    conversation = await queryOne<Conversation>(
      `UPDATE "Conversation"
          SET "status" = CASE WHEN "assignedToId" IS NOT NULL THEN 'ASSIGNED'::"ConversationStatus"
                              ELSE 'ACTIVE'::"ConversationStatus" END
        WHERE "id" = (
          SELECT "id" FROM "Conversation"
           WHERE "clientWaNumber" = $1 AND "status" = 'CLOSED'
           ORDER BY "updatedAt" DESC
           LIMIT 1
        )
        RETURNING *`,
      [clientWaNumber]
    );
    if (conversation) {
      console.log(`↩️ Reopened closed conversation ${conversation.id} for ${clientWaNumber}`);
    }
  }

  if (!conversation) {
    // Create new conversation
    conversation = await queryOne<Conversation>(
      `INSERT INTO "Conversation" ("clientWaNumber", "clientName", "status", "aiEnabled", "lastClientMessageAt")
       VALUES ($1, $2, 'ACTIVE', TRUE, NOW())
       RETURNING *`,
      [clientWaNumber, contactName]
    );
    if (!conversation) throw new Error("Failed to create conversation");

    console.log(`🆕 New conversation created for ${clientWaNumber}`);

    // Notify admin of new conversation
    await broadcastEvent("admin", "new_conversation", {
      conversationId: conversation.id,
      clientWaNumber,
      clientName: contactName,
      createdAt: conversation.createdAt,
    });
  } else {
    // Update existing conversation
    await execute(
      `UPDATE "Conversation"
       SET "lastClientMessageAt" = NOW(), "clientName" = $2
       WHERE "id" = $1`,
      [conversation.id, contactName || conversation.clientName]
    );
  }

  // Save the message
  const savedMessage = await queryOne<Message>(
    `INSERT INTO "Message"
      ("conversationId", "direction", "senderType", "content", "mediaUrl", "mediaType", "transcript", "mediaMimeType", "mediaBytes", "waMessageId", "status")
     VALUES ($1, 'inbound', 'CLIENT', $2, $3, $4, $5, $6, $7, $8, 'DELIVERED')
     RETURNING *`,
    [
      conversation.id,
      content,
      mediaUrl,
      mediaType,
      transcript,
      mediaMimeType,
      mediaBytes,
      waMessageId,
    ]
  );
  if (!savedMessage) throw new Error("Failed to save incoming message");

  // Mark as read on WhatsApp (blue ticks)
  try {
    await markAsRead(waMessageId);
  } catch (e) {
    console.warn("Failed to mark as read:", e);
  }

  // Real-time: push to conversation channel
  await broadcastEvent(
    `conversation-${conversation.id}`,
    "message_received",
    {
      id: savedMessage.id,
      content: savedMessage.content,
      senderType: "CLIENT",
      direction: "inbound",
      createdAt: savedMessage.createdAt,
    }
  );

  // Media we could not read at all — tell the applicant how to retry and stop.
  // (Media we DID read has a transcript, so it falls through to the AI turn.)
  if (mediaNotice) {
    try {
      const wamid = await sendTextMessage(clientWaNumber, mediaNotice);
      await execute(
        `INSERT INTO "Message" ("conversationId", "direction", "senderType", "content", "waMessageId", "status")
         VALUES ($1, 'outbound', 'AI_BOT', $2, $3, 'SENT')`,
        [conversation.id, mediaNotice, wamid]
      );
      await broadcastEvent(
        `conversation-${conversation.id}`,
        "message_received",
        { id: wamid, content: mediaNotice, senderType: "AI_BOT", direction: "outbound", createdAt: new Date() }
      );
    } catch (e) {
      console.warn("[webhook] Failed to send media notice:", e);
    }
    return;
  }

  // Anything with neither text nor a transcript has nothing for the AI to read.
  if (message.type !== "text" && !transcript) {
    return;
  }

  // Always notify assigned salesperson so inbox re-sorts (regardless of AI state)
  if (conversation.assignedToId) {
    await broadcastEvent(
      `sales-${conversation.assignedToId}`,
      "new_message",
      {
        conversationId: conversation.id,
        content: savedMessage.content,
        clientWaNumber,
        clientName: conversation.clientName,
        createdAt: savedMessage.createdAt,
      }
    );
  }

  // If AI is enabled for this conversation → queue AI reply
  if (conversation.aiEnabled) {
    // Check if global AI is enabled
    const config = await queryOne<Pick<WhatsAppConfig, "aiEnabled">>(
      `SELECT "aiEnabled" FROM "WhatsAppConfig" WHERE "isActive" = TRUE LIMIT 1`
    );

    if (config?.aiEnabled !== false) {
      after(async () => {
        await processAIReply(conversation.id, clientWaNumber);
      });
      console.log(`🤖 AI reply scheduled for conversation ${conversation.id}`);
    }
  }
}

// ==========================================
// Handle status updates (sent/delivered/read)
// ==========================================
async function handleStatusUpdate(status: {
  id: string;
  status: string;
  timestamp: string;
}) {
  const statusMap: Record<string, string> = {
    sent: "SENT",
    delivered: "DELIVERED",
    read: "READ",
    failed: "FAILED",
  };

  const dbStatus = statusMap[status.status];
  if (!dbStatus) return;

  try {
    const msg = await queryOne<{ conversationId: string }>(
      `UPDATE "Message" SET "status" = $2::"MessageStatus"
       WHERE "waMessageId" = $1
       RETURNING "conversationId"`,
      [status.id, dbStatus]
    );

    if (msg) {
      await broadcastEvent(
        `conversation-${msg.conversationId}`,
        "message_status_update",
        {
          waMessageId: status.id,
          status: dbStatus,
        }
      );
    }
  } catch {
    // Message might not exist yet — ignore
  }
}
