"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { InboxIcon, UserRound, UserCheck, RefreshCw, Clock } from "lucide-react";
import { Avatar, EmptyState, PageHeader, formatPhone, timeAgo } from "@/components/admin/ui";

interface Conversation {
  id: string;
  clientWaNumber: string;
  clientName?: string | null;
  needsHumanAt?: string | null;
  needsHumanReason?: string | null;
  updatedAt: string;
  messages?: { content: string; senderType: string }[];
}

interface Care360User {
  id: string;
  name: string;
}

export default function QueuePage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [care360Users, setCare360Users] = useState<Care360User[]>([]);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/admin/conversations?status=UNASSIGNED_QUEUE&limit=100");
    if (res.ok) {
      const data = await res.json();
      setConversations(data.conversations);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
    fetch("/api/admin/care360/users")
      .then(async r => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || "Could not load Care360 users");
        setCare360Users(data.users);
      })
      .catch(err => setUsersError(err.message));
  }, []);

  async function assign(conversationId: string, care360UserId: string) {
    setAssigning(conversationId);
    const res = await fetch(`/api/conversations/${conversationId}/care360-assignee`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ care360UserId }),
    });
    if (res.ok) {
      setConversations(prev => prev.filter(c => c.id !== conversationId));
    }
    setAssigning(null);
  }

  return (
    <div>
      <PageHeader
        eyebrow={<><InboxIcon size={13} /> Triage</>}
        title="Unassigned Queue"
        count={loading ? undefined : conversations.length}
        subtitle={`${conversations.length} conversation${conversations.length !== 1 ? "s" : ""} waiting for an owner`}
        actions={
          <button className="btn btn-outline" onClick={load} disabled={loading}>
            <RefreshCw size={15} style={{ animation: loading ? "spin 0.8s linear infinite" : undefined }} /> Refresh
          </button>
        }
      />

      {loading ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 18 }}>
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="card" style={{ padding: 22 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 18 }}>
                <span className="skeleton" style={{ width: 40, height: 40, borderRadius: 12 }} />
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <span className="skeleton" style={{ width: 140, height: 12 }} />
                  <span className="skeleton" style={{ width: 96, height: 10 }} />
                </div>
              </div>
              <span className="skeleton" style={{ width: "100%", height: 38, borderRadius: 12 }} />
            </div>
          ))}
        </div>
      ) : conversations.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<InboxIcon size={30} />}
            title="Queue is clear"
            text="Every conversation has an owner. New hand-offs from the bot will land here."
          />
        </div>
      ) : (
        <div className="stagger" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 18 }}>
          {conversations.map(conv => {
            const last = conv.messages?.[0];
            return (
              <div key={conv.id} className="card card-interactive" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <Avatar name={conv.clientName} seed={conv.clientWaNumber} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="text-truncate" style={{ fontSize: 15, fontWeight: 700 }}>
                      {conv.clientName || "Unknown applicant"}
                    </div>
                    <div className="tabular" style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 1 }}>
                      {formatPhone(conv.clientWaNumber)}
                    </div>
                  </div>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                    <Clock size={12} /> {timeAgo(conv.updatedAt)}
                  </span>
                  <Link href={`/conversations/${conv.id}`} className="btn btn-sm btn-secondary" title="Open conversation">
                    Open
                  </Link>
                </div>

                {conv.needsHumanAt && (
                  <div style={{
                    display: "flex", alignItems: "flex-start", gap: 8, padding: "9px 12px",
                    background: "linear-gradient(135deg, #fff8e8, #fff3d6)", borderRadius: 12,
                    border: "1px solid #fde7bb", color: "#8a4b05", fontSize: 12.5,
                  }}>
                    <UserRound size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>
                      <strong>Needs a human</strong>
                      {conv.needsHumanReason && <> — {conv.needsHumanReason}</>}
                    </span>
                  </div>
                )}

                {last && (
                  <div style={{
                    position: "relative", padding: "10px 12px", borderRadius: "4px 14px 14px 14px",
                    background: "var(--bg-subtle)", border: "1px solid var(--border-light)",
                    fontSize: 13, color: "var(--text-secondary)",
                    display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
                  }}>
                    <span style={{ fontWeight: 600, color: last.senderType === "CLIENT" ? "var(--primary)" : "var(--accent-dark)" }}>
                      {last.senderType === "CLIENT" ? "Applicant" : "Bot"}:
                    </span>{" "}
                    {last.content}
                  </div>
                )}

                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: "auto" }}>
                  <span className="avatar avatar-sm" style={{ background: "var(--primary-50)", color: "var(--primary)", boxShadow: "none" }}>
                    <UserCheck size={15} />
                  </span>
                  <select
                    className="select select-sm"
                    disabled={assigning === conv.id || !!usersError}
                    title={usersError ?? undefined}
                    onChange={e => e.target.value && assign(conv.id, e.target.value)}
                    value=""
                    aria-label={`Assign ${conv.clientName || conv.clientWaNumber}`}
                  >
                    <option value="">
                      {assigning === conv.id ? "Assigning…" : usersError ? "Care360 unavailable" : "Assign to Care360 user…"}
                    </option>
                    {care360Users.map(u => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
