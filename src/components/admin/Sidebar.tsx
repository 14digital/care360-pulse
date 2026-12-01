"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  LayoutDashboard,
  MessageSquare,
  InboxIcon,
  Users,
  Bot,
  FileText,
  BarChart3,
  LogOut,
} from "lucide-react";

const sections = [
  {
    label: "Workspace",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/conversations", label: "All Conversations", icon: MessageSquare },
      { href: "/queue", label: "Unassigned Queue", icon: InboxIcon, badge: "queue" as const },
    ],
  },
  {
    label: "Manage",
    items: [
      { href: "/team", label: "Team Management", icon: Users },
      { href: "/bot-config", label: "Bot Configuration", icon: Bot },
      { href: "/templates", label: "Templates", icon: FileText },
      { href: "/analytics", label: "Analytics", icon: BarChart3 },
    ],
  },
];

/** Polls the unassigned-queue size so admins see waiting applicants from any page. */
function useQueueCount() {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/admin/conversations?status=UNASSIGNED_QUEUE&limit=1");
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setCount(Number(data.total ?? 0));
      } catch {
        // Badge is decorative — ignore network errors.
      }
    }
    load();
    const id = setInterval(load, 30_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  return count;
}

export function AdminSidebar({ userName }: { userName: string }) {
  const pathname = usePathname();
  const queueCount = useQueueCount();

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <img
          src="/logo-sidebar.png"
          alt="Assisted Pulse"
          style={{ height: 38, width: "auto", maxWidth: "100%", objectFit: "contain" }}
        />
      </div>

      <nav className="sidebar-nav" aria-label="Main navigation">
        {sections.map((section) => (
          <div key={section.label} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <div className="sidebar-section-label">{section.label}</div>
            {section.items.map((item) => {
              const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
              const showBadge = "badge" in item && item.badge === "queue" && !!queueCount;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={item.label}
                  aria-current={isActive ? "page" : undefined}
                  className={`sidebar-link${isActive ? " is-active" : ""}`}
                >
                  <span className="sidebar-link-icon" style={{ position: "relative" }}>
                    <item.icon size={17} strokeWidth={2.1} />
                    {showBadge && (
                      <span
                        aria-hidden
                        style={{
                          position: "absolute",
                          top: -3,
                          right: -3,
                          width: 9,
                          height: 9,
                          borderRadius: "50%",
                          background: "#ffbb44",
                          boxShadow: "0 0 0 2px #0a56cf",
                        }}
                      />
                    )}
                  </span>
                  <span className="sidebar-link-label" style={{ flex: 1 }}>
                    {item.label}
                  </span>
                  {showBadge && (
                    <span
                      className="sidebar-link-label tabular"
                      style={{
                        minWidth: 22,
                        height: 22,
                        padding: "0 7px",
                        borderRadius: 99,
                        fontSize: 11.5,
                        fontWeight: 700,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "#ffbb44",
                        color: "#5a3a00",
                      }}
                    >
                      {queueCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-user">
          <div
            className="avatar avatar-sm"
            style={{ background: "var(--gradient-accent)", boxShadow: "0 4px 12px -4px rgba(47,149,133,0.8)" }}
          >
            {userName.charAt(0).toUpperCase()}
          </div>
          <div className="sidebar-user-meta" style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
            <span className="text-truncate" style={{ fontSize: 13.5, fontWeight: 700, color: "white" }}>
              {userName}
            </span>
            <span style={{ fontSize: 11.5, color: "rgba(255,255,255,0.7)" }}>Administrator</span>
          </div>
          <button
            className="sidebar-signout"
            onClick={() => signOut({ callbackUrl: "/login" })}
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
}
