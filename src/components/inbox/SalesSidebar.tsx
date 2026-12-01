"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { Inbox, Bell, BarChart2, Settings, LogOut } from "lucide-react";
import { NotificationBell } from "./NotificationBell";

const sections = [
  {
    label: "Workspace",
    items: [
      { href: "/inbox", label: "Inbox", icon: Inbox },
      { href: "/notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    label: "You",
    items: [
      { href: "/my-stats", label: "My Stats", icon: BarChart2 },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

/** Split "Name (Role)" — the Care360 label format — into its parts. */
function splitName(full: string) {
  const m = full.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  return m ? { name: m[1], role: m[2] } : { name: full, role: "Sales Person" };
}

export function SalesSidebar({ userName, userId }: { userName: string; userId: string }) {
  const pathname = usePathname();
  const { name, role } = splitName(userName);

  return (
    <aside className="sidebar">
      <div className="sidebar-brand" style={{ justifyContent: "space-between", gap: 8 }}>
        <img
          src="/logo-sidebar.png"
          alt="Assisted Pulse"
          style={{ height: 38, width: "auto", maxWidth: 170, objectFit: "contain" }}
        />
        <span className="sidebar-link-label" style={{ display: "inline-flex" }}>
          <NotificationBell userId={userId} />
        </span>
      </div>

      <nav className="sidebar-nav" aria-label="Main navigation">
        {sections.map((section) => (
          <div key={section.label} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <div className="sidebar-section-label">{section.label}</div>
            {section.items.map((item) => {
              const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={item.label}
                  aria-current={isActive ? "page" : undefined}
                  className={`sidebar-link${isActive ? " is-active" : ""}`}
                >
                  <span className="sidebar-link-icon">
                    <item.icon size={17} strokeWidth={2.1} />
                  </span>
                  <span className="sidebar-link-label">{item.label}</span>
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
            {name.charAt(0).toUpperCase()}
          </div>
          <div className="sidebar-user-meta" style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
            <span className="text-truncate" style={{ fontSize: 13.5, fontWeight: 700, color: "white" }} title={name}>
              {name}
            </span>
            <span className="text-truncate" style={{ fontSize: 11.5, color: "rgba(255,255,255,0.7)" }} title={role}>
              {role}
            </span>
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
