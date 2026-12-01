import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { query, queryOne } from "@/lib/db";
import type { Notification } from "@/types/db";
import { Bell, CheckCheck } from "lucide-react";
import { MarkAllReadButton } from "./MarkAllReadButton";
import { EmptyState, PageHeader } from "@/components/admin/ui";

function timeAgo(d: Date) {
  const diff = Date.now() - d.getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export default async function NotificationsPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const [notifications, unreadRow] = await Promise.all([
    query<Notification>(
      `SELECT * FROM "Notification"
       WHERE "userId" = $1
       ORDER BY "createdAt" DESC
       LIMIT 100`,
      [session.user.id]
    ),
    queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS "count" FROM "Notification"
       WHERE "userId" = $1 AND "isRead" = FALSE`,
      [session.user.id]
    ),
  ]);

  const unreadCount = Number(unreadRow?.count ?? 0);

  return (
    <div className="sales-page" style={{ maxWidth: 760 }}>
      <PageHeader
        eyebrow={<><Bell size={13} /> Inbox</>}
        title="Notifications"
        count={unreadCount > 0 ? unreadCount : undefined}
        subtitle={unreadCount > 0 ? `${unreadCount} unread` : "You're all caught up"}
        actions={unreadCount > 0 ? <MarkAllReadButton /> : undefined}
      />

      <div className="card animate-fade-in" style={{ overflow: "hidden", padding: 0 }}>
        {notifications.length === 0 ? (
          <EmptyState
            icon={<CheckCheck size={30} />}
            title="No notifications yet"
            text="New assignments and updates will show up here."
          />
        ) : (
          <ul className="stagger" style={{ listStyle: "none" }}>
            {notifications.map((n, i) => (
              <li
                key={n.id}
                style={{
                  padding: "16px 22px",
                  borderTop: i === 0 ? "none" : "1px solid var(--border-light)",
                  background: n.isRead ? "transparent" : "linear-gradient(90deg, var(--primary-50), transparent)",
                  display: "flex", gap: 14, alignItems: "flex-start",
                }}
              >
                <div
                  className="avatar avatar-sm"
                  style={
                    n.isRead
                      ? { background: "var(--bg-subtle)", color: "var(--text-muted)", border: "1px solid var(--border-light)", boxShadow: "none" }
                      : { background: "var(--gradient-primary)" }
                  }
                >
                  <Bell size={15} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: n.isRead ? 600 : 800 }}>{n.title}</div>
                  <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 2 }}>{n.body}</div>
                  <div className="tabular" style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6 }}>
                    {timeAgo(new Date(n.createdAt))}
                  </div>
                </div>
                {!n.isRead && (
                  <span className="pill-dot is-live" style={{ color: "var(--primary)", marginTop: 8 }} aria-label="Unread" />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
