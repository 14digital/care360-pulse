import { query, queryOne, execute } from "@/lib/db";
import type { User, WhatsAppConfig } from "@/types/db";
import { broadcastEvent } from "@/lib/realtime";
import { sendPushToUser } from "@/lib/push";

export async function assignConversationRoundRobin(
  conversationId: string
): Promise<void> {
  // Get all active sales persons ordered by rrSequence (lower = next in line)
  const activeSalesPersons = await query<User>(
    `SELECT * FROM "User" WHERE "role" = 'SALES_PERSON' AND "isActive" = TRUE ORDER BY "rrSequence" ASC`
  );

  if (activeSalesPersons.length === 0) {
    // No active sales persons — notify admins and keep UNASSIGNED_QUEUE
    const admins = await query<{ id: string }>(
      `SELECT "id" FROM "User" WHERE "role" = 'ADMIN' AND "isActive" = TRUE`
    );

    await Promise.all(
      admins.map((admin) =>
        execute(
          `INSERT INTO "Notification" ("userId", "title", "body", "type", "conversationId")
           VALUES ($1, $2, $3, 'system', $4)`,
          [
            admin.id,
            "No Sales Person Available",
            "A meeting was detected but no active sales person is available to assign.",
            conversationId,
          ]
        )
      )
    );

    await broadcastEvent("admin", "unassigned_queue_update", {
      conversationId,
      reason: "no_active_sales_persons",
    });

    // Real-time notification to admins
    await Promise.all(
      admins.map((admin) =>
        broadcastEvent(`notifications-${admin.id}`, "new_notification", {
          title: "No Sales Person Available",
          body: "A meeting was detected but no active sales person is available to assign.",
          conversationId,
        }).then(() => sendPushToUser(admin.id, {
          title: "No Sales Person Available",
          body: "A meeting was detected but no active sales person is available to assign.",
          url: "/queue",
        }))
      )
    );

    return;
  }

  // Get current round-robin pointer from WhatsAppConfig
  const config = await queryOne<WhatsAppConfig>(
    `SELECT * FROM "WhatsAppConfig" WHERE "isActive" = TRUE LIMIT 1`
  );

  const pointer = (config?.rrPointer ?? 0) % activeSalesPersons.length;
  const assignedTo = activeSalesPersons[pointer];
  const newPointer = (pointer + 1) % activeSalesPersons.length;

  // Assign conversation
  await execute(
    `UPDATE "Conversation"
     SET "assignedToId" = $2, "assignedAt" = NOW(), "status" = 'ASSIGNED'
     WHERE "id" = $1`,
    [conversationId, assignedTo.id]
  );

  // Advance the round-robin pointer
  if (config) {
    await execute(
      `UPDATE "WhatsAppConfig" SET "rrPointer" = $2 WHERE "id" = $1`,
      [config.id, newPointer]
    );
  }

  // Log the assignment
  await execute(
    `INSERT INTO "AssignmentLog" ("conversationId", "assignedToId", "method")
     VALUES ($1, $2, 'round_robin')`,
    [conversationId, assignedTo.id]
  );

  // Notify the assigned sales person
  const conversation = await queryOne<{
    clientName: string | null;
    clientWaNumber: string;
    needsHumanReason: string | null;
  }>(
    `SELECT "clientName", "clientWaNumber", "needsHumanReason" FROM "Conversation" WHERE "id" = $1`,
    [conversationId]
  );

  await execute(
    `INSERT INTO "Notification" ("userId", "title", "body", "type", "conversationId")
     VALUES ($1, $2, $3, 'assignment', $4)`,
    [
      assignedTo.id,
      "New Conversation Assigned",
      `Applicant ${conversation?.clientName || conversation?.clientWaNumber} has been assigned to you.`,
      conversationId,
    ]
  );

  // Realtime: notify the assigned sales person's inbox
  await broadcastEvent(
    `sales-${assignedTo.id}`,
    "conversation_assigned",
    {
      conversationId,
      clientName: conversation?.clientName,
      clientWaNumber: conversation?.clientWaNumber,
      needsHumanReason: conversation?.needsHumanReason,
    }
  );

  // Real-time notification bell + browser push
  await broadcastEvent(`notifications-${assignedTo.id}`, "new_notification", {
    title: "New Conversation Assigned",
    body: `Applicant ${conversation?.clientName || conversation?.clientWaNumber} has been assigned to you.`,
    conversationId,
  });
  await sendPushToUser(assignedTo.id, {
    title: "New Conversation Assigned",
    body: `Applicant ${conversation?.clientName || conversation?.clientWaNumber} has been assigned to you.`,
    url: "/inbox",
  });

  // Realtime: update admin's queue view
  await broadcastEvent("admin", "unassigned_queue_update", {
    conversationId,
    assignedToId: assignedTo.id,
    assignedToName: assignedTo.name,
  });

  console.log(
    `✅ Conversation ${conversationId} assigned to ${assignedTo.name} (round-robin)`
  );
}

export async function assignConversationManual(
  conversationId: string,
  assignedToId: string,
  assignedById: string,
  notes?: string
): Promise<void> {
  const conversation = await queryOne<{
    assignedToId: string | null;
    clientName: string | null;
    clientWaNumber: string;
  }>(
    `SELECT "assignedToId", "clientName", "clientWaNumber" FROM "Conversation" WHERE "id" = $1`,
    [conversationId]
  );

  if (!conversation) throw new Error("Conversation not found");

  const isReassign = !!conversation.assignedToId;

  // Reassign: remove old sales person's access
  if (isReassign && conversation.assignedToId !== assignedToId) {
    await broadcastEvent(
      `sales-${conversation.assignedToId}`,
      "conversation_reassigned",
      { conversationId, message: "This conversation has been reassigned." }
    );
  }

  // Update conversation
  await execute(
    `UPDATE "Conversation"
     SET "assignedToId" = $2, "assignedAt" = NOW(), "status" = 'ASSIGNED'
     WHERE "id" = $1`,
    [conversationId, assignedToId]
  );

  // Log the assignment
  await execute(
    `INSERT INTO "AssignmentLog" ("conversationId", "assignedToId", "method", "assignedById", "notes")
     VALUES ($1, $2, $3, $4, $5)`,
    [conversationId, assignedToId, isReassign ? "reassign" : "manual", assignedById, notes ?? null]
  );

  // Notify the new assignee
  await execute(
    `INSERT INTO "Notification" ("userId", "title", "body", "type", "conversationId")
     VALUES ($1, $2, $3, 'assignment', $4)`,
    [
      assignedToId,
      isReassign ? "Conversation Reassigned to You" : "New Conversation Assigned",
      `Client ${conversation.clientName || conversation.clientWaNumber} has been assigned to you.`,
      conversationId,
    ]
  );

  const assignedTo = await queryOne<{ name: string }>(
    `SELECT "name" FROM "User" WHERE "id" = $1`,
    [assignedToId]
  );

  // Realtime: notify new sales person
  await broadcastEvent(
    `sales-${assignedToId}`,
    "conversation_assigned",
    {
      conversationId,
      clientName: conversation.clientName,
      clientWaNumber: conversation.clientWaNumber,
    }
  );

  // Real-time notification bell + browser push
  await broadcastEvent(`notifications-${assignedToId}`, "new_notification", {
    title: isReassign ? "Conversation Reassigned to You" : "New Conversation Assigned",
    body: `Client ${conversation.clientName || conversation.clientWaNumber} has been assigned to you.`,
    conversationId,
  });
  await sendPushToUser(assignedToId, {
    title: isReassign ? "Conversation Reassigned to You" : "New Conversation Assigned",
    body: `Client ${conversation.clientName || conversation.clientWaNumber} has been assigned to you.`,
    url: "/inbox",
  });

  // Realtime: update admin view
  await broadcastEvent("admin", "unassigned_queue_update", {
    conversationId,
    assignedToId,
    assignedToName: assignedTo?.name,
  });

  console.log(
    `✅ Conversation ${conversationId} manually assigned to ${assignedTo?.name}`
  );
}
