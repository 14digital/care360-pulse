import { notFound } from "next/navigation";
import { queryOne } from "@/lib/db";
import { ensureCare360Reference, getBranches, getLookup } from "@/lib/care360";
import { AdminChatView } from "@/components/admin/AdminChatView";

// Admin oversight: open any conversation read-only. Replying is blocked both here
// (no reply box) and server-side in /api/messages/send.
export default async function AdminConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const exists = await queryOne<{ id: string }>(`SELECT "id" FROM "Conversation" WHERE "id" = $1`, [id]);
  if (!exists) notFound();

  await ensureCare360Reference();
  const [branches, nationalities, ethnicities, religions] = await Promise.all([
    getBranches(),
    getLookup("nationality"),
    getLookup("ethnicity"),
    getLookup("religion"),
  ]);

  return (
    <AdminChatView
      conversationId={id}
      care360Options={{
        branches: branches.map((b) => ({ refId: b.refId, name: b.name })),
        nationalities,
        ethnicities,
        religions,
      }}
    />
  );
}
