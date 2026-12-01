import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import type { Conversation, Message } from "@/types/db";
import { sendTextMessage, sendTemplateMessage, isWindowOpen } from "@/lib/whatsapp";
import { broadcastEvent } from "@/lib/realtime";
import { checkRateLimit } from "@/lib/ratelimit";
import { z } from "zod";

const sendMessageSchema = z.object({
  conversationId: z.string().uuid(),
  content: z.string().min(1),
  type: z.enum(["text", "template"]).default("text"),
  templateName: z.string().optional(),
  templateParams: z.array(z.string()).optional(),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!checkRateLimit(`msg:${session.user.id}`, 30, 60_000)) {
    return NextResponse.json({ error: "Too many messages. Please slow down." }, { status: 429 });
  }

  try {
    const body = await req.json();
    const data = sendMessageSchema.parse(body);

    // Fetch conversation
    const conversation = await queryOne<Conversation>(
      `SELECT * FROM "Conversation" WHERE "id" = $1`,
      [data.conversationId]
    );

    if (!conversation) {
      return NextResponse.json(
        { error: "Conversation not found" },
        { status: 404 }
      );
    }

    // Only the person the chat is assigned to may reply. Admins can open and read
    // any conversation, but replying stays with its owner.
    if (session.user.role !== "SALES_PERSON") {
      return NextResponse.json(
        { error: "Admins can view conversations but cannot reply. Assign it to someone to reply." },
        { status: 403 }
      );
    }
    if (conversation.assignedToId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let waMessageId: string;

    if (data.type === "text") {
      // Check 24h window for text messages
      if (!isWindowOpen(conversation.lastClientMessageAt)) {
        return NextResponse.json(
          {
            error: "24-hour window expired. Use a template message instead.",
            windowExpired: true,
          },
          { status: 400 }
        );
      }

      // Send via WhatsApp API
      waMessageId = await sendTextMessage(
        conversation.clientWaNumber,
        data.content
      );
    } else {
      // Template message — no window restriction
      if (!data.templateName) {
        return NextResponse.json(
          { error: "templateName required for template messages" },
          { status: 400 }
        );
      }

      waMessageId = await sendTemplateMessage(
        conversation.clientWaNumber,
        data.templateName,
        data.templateParams || []
      );
    }

    // Save message to DB
    const message = await queryOne<Message>(
      `INSERT INTO "Message"
        ("conversationId", "direction", "senderType", "sentById", "content", "waMessageId", "status", "isTemplate", "templateName", "templateParams")
       VALUES ($1, 'outbound', 'SALES_PERSON', $2, $3, $4, 'SENT', $5, $6, $7::jsonb)
       RETURNING *`,
      [
        conversation.id,
        session.user.id,
        data.content,
        waMessageId,
        data.type === "template",
        data.templateName || null,
        data.templateParams ? JSON.stringify(data.templateParams) : null,
      ]
    );

    if (!message) {
      return NextResponse.json({ error: "Failed to save message" }, { status: 500 });
    }

    // Real-time: push to conversation channel
    await broadcastEvent(
      `conversation-${conversation.id}`,
      "message_received",
      {
        id: message.id,
        content: message.content,
        senderType: "SALES_PERSON",
        direction: "outbound",
        sentById: session.user.id,
        createdAt: message.createdAt,
      }
    );

    return NextResponse.json(message, { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: (err as z.ZodError).issues[0].message },
        { status: 400 }
      );
    }
    console.error("Send message error:", err);
    return NextResponse.json(
      { error: "Failed to send message" },
      { status: 500 }
    );
  }
}
