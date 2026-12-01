import Link from "next/link";
import { auth } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import {
  MessageSquare,
  CheckCircle2,
  InboxIcon,
  Users,
  ArrowUpRight,
  Sparkles,
  ChevronRight,
} from "lucide-react";
import { Avatar, EmptyState, StatusPill, formatPhone, timeAgo } from "@/components/admin/ui";

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export default async function DashboardPage() {
  const session = await auth();

  const [
    totalConversationsRow,
    applicationsSubmittedRow,
    unassignedCountRow,
    activeSalesPersonsRow,
    aiActiveRow,
    recentConversations,
  ] = await Promise.all([
    queryOne<{ count: string }>(`SELECT COUNT(*)::text AS "count" FROM "Conversation"`),
    queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS "count" FROM "ApplicantProfile" WHERE "care360ApplicantId" IS NOT NULL`
    ),
    queryOne<{ count: string }>(
      // Same definition as /queue and the sidebar badge (see /api/admin/conversations).
      `SELECT COUNT(*)::text AS "count" FROM "Conversation" WHERE "assignedToId" IS NULL AND "care360AssigneeId" IS NULL AND "status" <> 'CLOSED'`
    ),
    queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS "count" FROM "User" WHERE "role" = 'SALES_PERSON' AND "isActive" = TRUE`
    ),
    queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS "count" FROM "Conversation" WHERE "aiEnabled" = TRUE AND "status" <> 'CLOSED'`
    ),
    query<{
      id: string;
      clientName: string | null;
      clientWaNumber: string;
      status: string;
      updatedAt: Date;
      lastMessage: string | null;
    }>(
      `SELECT c."id", c."clientName", c."clientWaNumber", c."status", c."updatedAt",
              (SELECT m."content" FROM "Message" m
                WHERE m."conversationId" = c."id"
                ORDER BY m."createdAt" DESC LIMIT 1) AS "lastMessage"
       FROM "Conversation" c
       ORDER BY c."updatedAt" DESC
       LIMIT 6`
    ),
  ]);

  const total = Number(totalConversationsRow?.count ?? 0);
  const submitted = Number(applicationsSubmittedRow?.count ?? 0);
  const unassigned = Number(unassignedCountRow?.count ?? 0);
  const aiActive = Number(aiActiveRow?.count ?? 0);
  const conversionRate = total > 0 ? Math.round((submitted / total) * 100) : 0;

  const stats = [
    {
      label: "Total Conversations",
      value: total,
      icon: MessageSquare,
      gradient: "linear-gradient(135deg, #3b7fe6, #0a56cf)",
      glow: "rgba(10, 86, 207, 0.14)",
      href: "/conversations",
    },
    {
      label: "Applications Submitted",
      value: submitted,
      icon: CheckCircle2,
      gradient: "linear-gradient(135deg, #6fd3c3, #2f9585)",
      glow: "rgba(85, 192, 175, 0.2)",
      href: "/analytics",
    },
    {
      label: "Unassigned Queue",
      value: unassigned,
      icon: InboxIcon,
      gradient: "linear-gradient(135deg, #ffc966, #f59e0b)",
      glow: "rgba(245, 158, 11, 0.18)",
      href: "/queue",
    },
    {
      label: "Active Sales Persons",
      value: Number(activeSalesPersonsRow?.count ?? 0),
      icon: Users,
      gradient: "linear-gradient(135deg, #7c9cf5, #4b5fd6)",
      glow: "rgba(75, 95, 214, 0.16)",
      href: "/team",
    },
  ];

  const firstName = (session?.user?.name || "Admin").split(" ")[0];
  const today = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div>
      {/* Hero */}
      <section className="hero animate-fade-in" style={{ marginBottom: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 24, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ maxWidth: 560 }}>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "5px 12px",
                borderRadius: 99,
                background: "rgba(255,255,255,0.16)",
                border: "1px solid rgba(255,255,255,0.22)",
                fontSize: 12,
                fontWeight: 600,
                marginBottom: 14,
              }}
            >
              <Sparkles size={13} /> {today}
            </div>
            <h1 style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.15 }}>
              {greeting()}, {firstName}
            </h1>
            <p style={{ marginTop: 8, fontSize: 15, color: "rgba(255,255,255,0.85)", lineHeight: 1.6 }}>
              {unassigned > 0
                ? `${unassigned} applicant${unassigned === 1 ? " is" : "s are"} waiting in the queue. The AI assistant is handling ${aiActive} live conversation${aiActive === 1 ? "" : "s"}.`
                : `Your queue is clear. The AI assistant is handling ${aiActive} live conversation${aiActive === 1 ? "" : "s"}.`}
            </p>
            <div style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap" }}>
              <Link
                href={unassigned > 0 ? "/queue" : "/conversations"}
                className="btn"
                style={{ background: "#fff", color: "var(--primary)", boxShadow: "0 8px 20px -8px rgba(0,0,0,0.35)" }}
              >
                {unassigned > 0 ? "Review queue" : "Open conversations"} <ArrowUpRight size={16} />
              </Link>
              <Link
                href="/bot-config"
                className="btn"
                style={{ background: "rgba(255,255,255,0.14)", color: "#fff", border: "1px solid rgba(255,255,255,0.25)" }}
              >
                Bot settings
              </Link>
            </div>
          </div>

          {/* Conversion ring */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 18,
              padding: "18px 22px",
              borderRadius: 20,
              background: "rgba(255,255,255,0.12)",
              border: "1px solid rgba(255,255,255,0.2)",
              backdropFilter: "blur(10px)",
            }}
          >
            <div
              style={{
                width: 88,
                height: 88,
                borderRadius: "50%",
                background: `conic-gradient(#7fe0d1 ${conversionRate * 3.6}deg, rgba(255,255,255,0.18) 0deg)`,
                display: "grid",
                placeItems: "center",
              }}
              role="img"
              aria-label={`${conversionRate}% of conversations submitted`}
            >
              <div
                style={{
                  width: 70,
                  height: 70,
                  borderRadius: "50%",
                  background: "#0a4fbd",
                  display: "grid",
                  placeItems: "center",
                  fontSize: 20,
                  fontWeight: 800,
                }}
                className="tabular"
              >
                {conversionRate}%
              </div>
            </div>
            <div>
              <div style={{ fontSize: 13, color: "rgba(255,255,255,0.75)", fontWeight: 500 }}>Conversion rate</div>
              <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>
                {submitted} of {total} submitted
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Stats */}
      <div
        className="stagger"
        style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 18 }}
      >
        {stats.map((stat) => (
          <Link
            key={stat.label}
            href={stat.href}
            className="card card-interactive stat-card"
            style={{ textDecoration: "none", color: "inherit", ["--stat-glow" as string]: stat.glow }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 20 }}>
              <div className="stat-icon" style={{ background: stat.gradient }}>
                <stat.icon size={22} />
              </div>
              <ArrowUpRight size={18} style={{ color: "var(--text-muted)" }} />
            </div>
            <div className="stat-value">{stat.value.toLocaleString()}</div>
            <div className="stat-label">{stat.label}</div>
          </Link>
        ))}
      </div>

      {/* Recent conversations */}
      <div className="card animate-fade-in" style={{ marginTop: 24, overflow: "hidden", animationDelay: "0.2s" }}>
        <div className="card-header">
          <div>
            <div className="card-title">Recent activity</div>
            <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 2 }}>
              Latest applicant conversations
            </div>
          </div>
          <Link href="/conversations" className="btn btn-sm btn-secondary">
            View all <ChevronRight size={14} />
          </Link>
        </div>

        {recentConversations.length === 0 ? (
          <EmptyState
            icon={<MessageSquare size={30} />}
            title="No activity yet"
            text="Activity will appear here as applicants message you on WhatsApp."
          />
        ) : (
          <ul style={{ listStyle: "none" }}>
            {recentConversations.map((c, i) => (
              <li
                key={c.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  padding: "14px 22px",
                  borderTop: i === 0 ? "none" : "1px solid var(--border-light)",
                }}
              >
                <Avatar name={c.clientName} seed={c.clientWaNumber} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 700 }}>{c.clientName || "Unknown applicant"}</span>
                    <span className="tabular" style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                      {formatPhone(c.clientWaNumber)}
                    </span>
                  </div>
                  {c.lastMessage && (
                    <div className="text-truncate" style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 2 }}>
                      {c.lastMessage}
                    </div>
                  )}
                </div>
                <div className="hide-sm">
                  <StatusPill status={c.status} />
                </div>
                <span
                  className="tabular"
                  style={{ fontSize: 12.5, color: "var(--text-muted)", whiteSpace: "nowrap", minWidth: 64, textAlign: "right" }}
                >
                  {timeAgo(c.updatedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
