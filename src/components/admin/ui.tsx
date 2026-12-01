import type { CSSProperties, ReactNode } from "react";

/* Shared presentational helpers for the admin pages. Server-safe (no hooks). */

export const STATUS_META: Record<string, { label: string; className: string; live?: boolean }> = {
  ACTIVE: { label: "Active", className: "pill-active", live: true },
  ASSIGNED: { label: "Assigned", className: "pill-assigned" },
  HUMAN_TAKEOVER: { label: "Human takeover", className: "pill-takeover", live: true },
  UNASSIGNED_QUEUE: { label: "In queue", className: "pill-queue" },
  CLOSED: { label: "Closed", className: "pill-closed" },
};

export function StatusPill({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? {
    label: status.replace(/_/g, " ").toLowerCase(),
    className: "pill-closed",
  };
  return (
    <span className={`pill ${meta.className}`}>
      <span className={`pill-dot${meta.live ? " is-live" : ""}`} />
      {meta.label}
    </span>
  );
}

// Blue/teal-family gradients so avatars stay on-brand but are distinguishable.
const AVATAR_GRADIENTS = [
  "linear-gradient(135deg, #3b7fe6, #0a56cf)",
  "linear-gradient(135deg, #6fd3c3, #2f9585)",
  "linear-gradient(135deg, #5b8def, #3047c9)",
  "linear-gradient(135deg, #4fb8e8, #1673c4)",
  "linear-gradient(135deg, #7c9cf5, #4b5fd6)",
  "linear-gradient(135deg, #48c7b0, #1e7fa8)",
];

function hash(input: string) {
  let h = 0;
  for (let i = 0; i < input.length; i++) h = (h * 31 + input.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function initials(name?: string | null, fallback = "?") {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function Avatar({
  name,
  seed,
  size = "md",
  style,
}: {
  name?: string | null;
  seed: string;
  size?: "sm" | "md";
  style?: CSSProperties;
}) {
  return (
    <div
      className={`avatar${size === "sm" ? " avatar-sm" : ""}`}
      style={{ background: AVATAR_GRADIENTS[hash(seed) % AVATAR_GRADIENTS.length], ...style }}
      aria-hidden
    >
      {initials(name, "#")}
    </div>
  );
}

export function timeAgo(d: string | Date) {
  const diff = Date.now() - new Date(d).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function formatPhone(n: string) {
  return n.startsWith("+") ? n : `+${n}`;
}

export function PageHeader({
  eyebrow,
  title,
  count,
  subtitle,
  actions,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  count?: number;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="page-header animate-fade-in">
      <div>
        {eyebrow && <div className="page-eyebrow">{eyebrow}</div>}
        <h1 className="page-title">
          {title}
          {typeof count === "number" && <span className="count-chip tabular">{count}</span>}
        </h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div style={{ display: "flex", gap: 10, alignItems: "center" }}>{actions}</div>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  text,
}: {
  icon: ReactNode;
  title: string;
  text?: string;
}) {
  return (
    <div className="empty-state animate-fade-in">
      <div className="empty-state-icon">{icon}</div>
      <div className="empty-state-title">{title}</div>
      {text && <div className="empty-state-text">{text}</div>}
    </div>
  );
}
