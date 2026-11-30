import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { query, queryOne } from "@/lib/db";
import { MessageSquare, CheckCircle2, TrendingUp, BarChart2 } from "lucide-react";

export default async function MyStatsPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const userId = session.user.id;

  const [
    totalAssignedRow,
    activeConversationsRow,
    messagesSentRow,
    assignedConversations,
  ] = await Promise.all([
    queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS "count" FROM "Conversation" WHERE "assignedToId" = $1`,
      [userId]
    ),
    queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS "count" FROM "Conversation"
       WHERE "assignedToId" = $1 AND "status" IN ('ASSIGNED', 'HUMAN_TAKEOVER')`,
      [userId]
    ),
    queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS "count" FROM "Message" WHERE "sentById" = $1`,
      [userId]
    ),
    query<{ clientWaNumber: string }>(
      `SELECT DISTINCT "clientWaNumber" FROM "Conversation" WHERE "assignedToId" = $1`,
      [userId]
    ),
  ]);

  const totalAssigned = Number(totalAssignedRow?.count ?? 0);
  const activeConversations = Number(activeConversationsRow?.count ?? 0);
  const messagesSent = Number(messagesSentRow?.count ?? 0);

  const assignedNumbers = assignedConversations.map((c) => c.clientWaNumber);
  const completedRow =
    assignedNumbers.length > 0
      ? await queryOne<{ count: string }>(
          `SELECT COUNT(*)::text AS "count" FROM "ApplicantProfile"
           WHERE "waNumber" = ANY($1::text[]) AND "care360ApplicantId" IS NOT NULL`,
          [assignedNumbers]
        )
      : null;
  const applicationsCompleted = Number(completedRow?.count ?? 0);

  return (
    <div>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.4px", display: "flex", alignItems: "center", gap: 8 }}>
          <BarChart2 size={20} />
          My Stats
        </h1>
        <p style={{ color: "var(--text-secondary)", fontSize: 13, marginTop: 4 }}>
          Your personal performance overview
        </p>
      </div>

      {/* Stat cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 16, marginBottom: 28 }}>
        {[
          { label: "Total Assigned", value: totalAssigned, icon: MessageSquare, color: "#0a56cf", bg: "#e7f0fc" },
          { label: "Active Now", value: activeConversations, icon: TrendingUp, color: "#55c0af", bg: "#e8f8f6" },
          { label: "Applications Completed", value: applicationsCompleted, icon: CheckCircle2, color: "#06b6d4", bg: "#cffafe" },
          { label: "Messages Sent", value: messagesSent, icon: MessageSquare, color: "#f59e0b", bg: "#fef3c7" },
        ].map(stat => (
          <div key={stat.label} className="card" style={{ padding: 20 }}>
            <div style={{
              width: 40, height: 40, borderRadius: 10,
              background: stat.bg, color: stat.color,
              display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 12,
            }}>
              <stat.icon size={20} />
            </div>
            <div style={{ fontSize: 28, fontWeight: 700, color: "var(--text-primary)", lineHeight: 1 }}>{stat.value}</div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 5, fontWeight: 500 }}>{stat.label}</div>
          </div>
        ))}
      </div>

      {totalAssigned === 0 && (
        <div className="card" style={{ padding: 32, marginTop: 20, textAlign: "center", color: "var(--text-muted)", fontSize: 14 }}>
          No conversations assigned to you yet. Stats will appear once you receive your first assignment.
        </div>
      )}
    </div>
  );
}
