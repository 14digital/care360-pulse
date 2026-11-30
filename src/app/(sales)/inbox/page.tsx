import { auth } from "@/lib/auth";
import { query } from "@/lib/db";
import type { Conversation, Message } from "@/types/db";
import { InboxClient } from "@/components/inbox/InboxClient";
import { getBranches, getLookup } from "@/lib/care360";
import { Suspense } from "react";

export default async function InboxPage() {
  const session = await auth();
  const userId = session!.user.id as string;

  // Fetch initial conversations server-side for fast first load
  type Row = Conversation & { lastMessage: Message | null };
  const rows = await query<Row>(
    `SELECT c.*,
            (
              SELECT row_to_json(m.*)
              FROM "Message" m
              WHERE m."conversationId" = c."id"
              ORDER BY m."createdAt" DESC
              LIMIT 1
            ) AS "lastMessage"
     FROM "Conversation" c
     WHERE c."assignedToId" = $1
     ORDER BY c."updatedAt" DESC`,
    [userId]
  );

  const conversations = rows.map(({ lastMessage, ...conv }) => ({
    ...conv,
    messages: lastMessage ? [lastMessage] : [],
  }));

  // Serialize dates for client component
  const serialized = JSON.parse(JSON.stringify(conversations));

  // Cached Care360 dropdowns. The panel edits these fields as selects so a
  // recruiter picks a real id instead of typing one Care360 would reject.
  const [branches, nationalities, ethnicities, religions] = await Promise.all([
    getBranches(),
    getLookup("nationality"),
    getLookup("ethnicity"),
    getLookup("religion"),
  ]);

  return (
    <Suspense fallback={null}>
      <InboxClient
        initialConversations={serialized}
        userId={userId}
        care360Options={{
          branches: branches.map((b) => ({ refId: b.refId, name: b.name })),
          nationalities,
          ethnicities,
          religions,
        }}
      />
    </Suspense>
  );
}
