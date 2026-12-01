import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { query, queryOne } from "@/lib/db";
import { MessageSquare, CheckCircle2, TrendingUp, BarChart2, Send } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/admin/ui";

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

  const completionRate = totalAssigned > 0 ? Math.round((applicationsCompleted / totalAssigned) * 100) : 0;

  const stats = [
    { label: "Total Assigned", value: totalAssigned, icon: MessageSquare, gradient: "linear-gradient(135deg, #3b7fe6, #0a56cf)", glow: "rgba(10, 86, 207, 0.14)" },
    { label: "Active Now", value: activeConversations, icon: TrendingUp, gradient: "linear-gradient(135deg, #6fd3c3, #2f9585)", glow: "rgba(85, 192, 175, 0.2)" },
    { label: "Applications Completed", value: applicationsCompleted, icon: CheckCircle2, gradient: "linear-gradient(135deg, #7c9cf5, #4b5fd6)", glow: "rgba(75, 95, 214, 0.16)" },
    { label: "Messages Sent", value: messagesSent, icon: Send, gradient: "linear-gradient(135deg, #ffc966, #f59e0b)", glow: "rgba(245, 158, 11, 0.18)" },
  ];

  return (
    <div className="sales-page">
      <PageHeader
        eyebrow={<><BarChart2 size={13} /> Performance</>}
        title="My Stats"
        subtitle="Your personal performance overview"
      />

      <div className="stagger" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 18 }}>
        {stats.map((stat) => (
          <div key={stat.label} className="card stat-card" style={{ ["--stat-glow" as string]: stat.glow }}>
            <div className="stat-icon" style={{ background: stat.gradient, marginBottom: 20 }}>
              <stat.icon size={22} />
            </div>
            <div className="stat-value">{stat.value.toLocaleString()}</div>
            <div className="stat-label">{stat.label}</div>
          </div>
        ))}
      </div>

      {totalAssigned === 0 ? (
        <div className="card" style={{ marginTop: 24 }}>
          <EmptyState
            icon={<MessageSquare size={30} />}
            title="No assignments yet"
            text="Your stats will appear once a conversation is assigned to you."
          />
        </div>
      ) : (
        <div className="card animate-fade-in" style={{ marginTop: 24, padding: 22, animationDelay: "0.2s" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
            <div>
              <div className="card-title">Completion rate</div>
              <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 2 }}>
                Assigned applicants submitted to Care360
              </div>
            </div>
            <span className="stat-value tabular" style={{ fontSize: 28 }}>{completionRate}%</span>
          </div>
          <div className="progress-track" style={{ height: 10 }}>
            <div className="progress-fill" style={{ width: `${completionRate}%` }} />
          </div>
        </div>
      )}
    </div>
  );
}
