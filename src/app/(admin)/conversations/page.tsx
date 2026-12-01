"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { Search, Bot, RefreshCw, MessageSquare, UserCheck, UserRound } from "lucide-react";
import { Avatar, EmptyState, PageHeader, StatusPill, formatPhone, timeAgo } from "@/components/admin/ui";

interface Conversation {
  id: string;
  clientWaNumber: string;
  clientName?: string | null;
  status: string;
  aiEnabled: boolean;
  needsHumanAt?: string | null;
  updatedAt: string;
  assignedTo?: { id: string; name: string } | null;
  care360AssigneeId?: string | null;
  care360AssigneeName?: string | null;
  messages?: { content: string; senderType: string; createdAt: string }[];
}

interface Care360User {
  id: string;
  name: string;
  managerName: string | null;
}

const STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "ACTIVE", label: "Active" },
  { value: "ASSIGNED", label: "Assigned" },
  { value: "HUMAN_TAKEOVER", label: "Human takeover" },
  { value: "UNASSIGNED_QUEUE", label: "In queue" },
  { value: "CLOSED", label: "Closed" },
];

const SENDER_LABEL: Record<string, string> = {
  CLIENT: "",
  AI_BOT: "Bot: ",
  SALES_PERSON: "Agent: ",
  SYSTEM: "System: ",
};

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 5 }).map((_, i) => (
        <tr key={i}>
          <td>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <span className="skeleton" style={{ width: 40, height: 40, borderRadius: 12 }} />
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <span className="skeleton" style={{ width: 140, height: 12 }} />
                <span className="skeleton" style={{ width: 100, height: 10 }} />
              </div>
            </div>
          </td>
          <td><span className="skeleton" style={{ width: 80, height: 22, borderRadius: 99 }} /></td>
          <td className="hide-sm"><span className="skeleton" style={{ width: 56, height: 22, borderRadius: 99 }} /></td>
          <td className="hide-sm"><span className="skeleton" style={{ width: 60, height: 12 }} /></td>
          <td><span className="skeleton" style={{ width: 150, height: 32, borderRadius: 10 }} /></td>
        </tr>
      ))}
    </>
  );
}

export default function ConversationsPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [care360Users, setCare360Users] = useState<Care360User[]>([]);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<string | null>(null);
  const hasLoaded = useRef(false);
  const router = useRouter();

  // Debounce so we don't hit the API on every keystroke.
  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(id);
  }, [search]);

  const load = useCallback(async () => {
    if (hasLoaded.current) setRefreshing(true);
    else setLoading(true);
    const params = new URLSearchParams();
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (statusFilter) params.set("status", statusFilter);
    try {
      const res = await fetch(`/api/admin/conversations?${params}`);
      if (res.ok) {
        const data = await res.json();
        setConversations(data.conversations);
        setTotal(data.total);
      }
    } finally {
      hasLoaded.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [debouncedSearch, statusFilter]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    fetch("/api/admin/care360/users")
      .then(async r => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || "Could not load Care360 users");
        setCare360Users(data.users);
      })
      .catch(err => setUsersError(err.message));
  }, []);

  async function assign(conversationId: string, care360UserId: string | null) {
    setAssigning(conversationId);
    const res = await fetch(`/api/conversations/${conversationId}/care360-assignee`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ care360UserId }),
    });
    if (res.ok) {
      const { assignee } = await res.json();
      setConversations(prev => prev.map(c => c.id === conversationId
        ? { ...c, care360AssigneeId: assignee?.id ?? null, care360AssigneeName: assignee?.name ?? null }
        : c));
    }
    setAssigning(null);
  }

  const isFiltered = !!debouncedSearch || !!statusFilter;

  return (
    <div>
      <PageHeader
        eyebrow={<><MessageSquare size={13} /> Inbox</>}
        title="All Conversations"
        count={total}
        subtitle="Every WhatsApp applicant conversation, with live status and ownership."
        actions={
          <button className="btn btn-outline" onClick={load} disabled={refreshing || loading}>
            <RefreshCw
              size={15}
              style={{ animation: refreshing ? "spin 0.8s linear infinite" : undefined }}
            />
            Refresh
          </button>
        }
      />

      <div className="card animate-fade-in" style={{ padding: 0, overflow: "hidden", animationDelay: "0.05s" }}>
        {/* Toolbar */}
        <div className="toolbar" style={{ borderBottom: "1px solid var(--border-light)" }}>
          <div className="search-field" style={{ maxWidth: 360 }}>
            <Search size={16} />
            <input
              className="input"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by name or number…"
              aria-label="Search conversations"
            />
          </div>
          <div className="segmented" role="tablist" aria-label="Filter by status">
            {STATUS_FILTERS.map(f => (
              <button
                key={f.value}
                role="tab"
                aria-selected={statusFilter === f.value}
                className={`segmented-item${statusFilter === f.value ? " is-active" : ""}`}
                onClick={() => setStatusFilter(f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div style={{ overflowX: "auto" }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Applicant</th>
                <th>Status</th>
                <th className="hide-sm">AI</th>
                <th className="hide-sm">Last activity</th>
                <th>Owner</th>
              </tr>
            </thead>
            <tbody style={{ opacity: refreshing ? 0.6 : 1, transition: "opacity 0.2s ease" }}>
              {loading ? (
                <SkeletonRows />
              ) : conversations.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ background: "transparent" }}>
                    <EmptyState
                      icon={<MessageSquare size={30} />}
                      title={isFiltered ? "No matching conversations" : "No conversations yet"}
                      text={
                        isFiltered
                          ? "Try a different search or status filter."
                          : "When applicants message your WhatsApp number, they'll appear here."
                      }
                    />
                  </td>
                </tr>
              ) : conversations.map((conv, i) => {
                const last = conv.messages?.[0];
                return (
                  <tr
                    key={conv.id}
                    style={{ animationDelay: `${Math.min(i, 10) * 0.03}s`, cursor: "pointer" }}
                    title="Open conversation"
                    onClick={(e) => {
                      // The owner dropdown lives in the row — don't navigate when using it.
                      if ((e.target as HTMLElement).closest("select, option, a, button")) return;
                      router.push(`/conversations/${conv.id}`);
                    }}
                  >
                    <td style={{ minWidth: 260 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <Avatar name={conv.clientName} seed={conv.clientWaNumber} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span style={{ fontWeight: 700, color: "var(--text-primary)" }}>
                              {conv.clientName || "Unknown applicant"}
                            </span>
                            {conv.needsHumanAt && (
                              <span
                                title="Needs a human"
                                style={{ display: "inline-flex", color: "#d97706" }}
                              >
                                <UserRound size={14} />
                              </span>
                            )}
                          </div>
                          <div className="tabular" style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 1 }}>
                            {formatPhone(conv.clientWaNumber)}
                          </div>
                          {last && (
                            <div
                              className="text-truncate"
                              style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 4, maxWidth: 320 }}
                            >
                              <span style={{ color: "var(--text-muted)" }}>{SENDER_LABEL[last.senderType] ?? ""}</span>
                              {last.content}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td><StatusPill status={conv.status} /></td>
                    <td className="hide-sm">
                      <span className={`ai-chip ${conv.aiEnabled ? "is-on" : "is-off"}`}>
                        <Bot size={13} /> {conv.aiEnabled ? "On" : "Off"}
                      </span>
                    </td>
                    <td className="hide-sm tabular" style={{ color: "var(--text-secondary)", whiteSpace: "nowrap", fontSize: 13 }}>
                      {timeAgo(conv.updatedAt)}
                    </td>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {conv.care360AssigneeId ? (
                          <Avatar size="sm" name={conv.care360AssigneeName} seed={conv.care360AssigneeId} />
                        ) : (
                          <span
                            className="avatar avatar-sm"
                            style={{ background: "var(--bg-subtle)", color: "var(--text-muted)", border: "1px dashed var(--border)", boxShadow: "none" }}
                          >
                            <UserCheck size={14} />
                          </span>
                        )}
                        <select
                          className="select select-sm"
                          style={{ width: "auto", minWidth: 180, maxWidth: 220 }}
                          disabled={assigning === conv.id || (!!usersError && !conv.care360AssigneeId)}
                          onChange={e => assign(conv.id, e.target.value || null)}
                          value={conv.care360AssigneeId ?? ""}
                          aria-label={`Assign ${conv.clientName || conv.clientWaNumber}`}
                          title={usersError ?? undefined}
                        >
                          <option value="">
                            {assigning === conv.id ? "Saving…" : usersError ? "Care360 unavailable" : "Unassigned"}
                          </option>
                          {/* Keep the saved owner visible even if Care360 no longer lists them. */}
                          {conv.care360AssigneeId && !care360Users.some(u => u.id === conv.care360AssigneeId) && (
                            <option value={conv.care360AssigneeId}>{conv.care360AssigneeName ?? "Unknown user"}</option>
                          )}
                          {care360Users.map(u => (
                            <option key={u.id} value={u.id}>{u.name}</option>
                          ))}
                        </select>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {!loading && conversations.length > 0 && (
          <div
            style={{
              padding: "12px 18px",
              borderTop: "1px solid var(--border-light)",
              fontSize: 12.5,
              color: "var(--text-muted)",
              background: "var(--bg-subtle)",
            }}
          >
            Showing <strong className="tabular" style={{ color: "var(--text-secondary)" }}>{conversations.length}</strong> of{" "}
            <strong className="tabular" style={{ color: "var(--text-secondary)" }}>{total}</strong> conversations
          </div>
        )}
      </div>
    </div>
  );
}
