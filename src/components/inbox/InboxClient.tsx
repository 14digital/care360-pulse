"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { getSupabaseClient } from "@/lib/supabase-client";
import { MessageBubble } from "./MessageBubble";
import { ReplyBox } from "./ReplyBox";
import { ApplicantInfoPanel, type Care360Options } from "./ApplicantInfoPanel";
import { WindowExpiryBanner } from "./WindowExpiryBanner";
import { SubmitApplicantButton, type ApplicantProfileLite } from "./SubmitApplicantButton";
import { Search, MessageSquare, Bot, Clock, UserRound } from "lucide-react";
import { Avatar, EmptyState } from "@/components/admin/ui";

interface Message {
  id: string;
  conversationId: string;
  senderType: string;
  content: string;
  status: string;
  direction: string;
  createdAt: string;
  isTemplate?: boolean;
  templateName?: string | null;
  templateParams?: Record<string, unknown> | null;
}

interface Conversation {
  id: string;
  clientWaNumber: string;
  clientName?: string | null;
  status: string;
  aiEnabled: boolean;
  lastClientMessageAt?: string | null;
  internalNotes?: string | null;
  needsHumanAt?: string | null;
  needsHumanReason?: string | null;
  updatedAt: string;
  messages?: Message[];
}

function isWindowExpired(lastClientMessageAt: string | null | undefined): boolean {
  if (!lastClientMessageAt) return true;
  const elapsed = Date.now() - new Date(lastClientMessageAt).getTime();
  return elapsed >= 24 * 60 * 60 * 1000;
}

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function InboxClient({
  initialConversations,
  userId,
  care360Options,
}: {
  initialConversations: Conversation[];
  userId: string;
  care360Options: Care360Options;
}) {
  const searchParams = useSearchParams();
  const [conversations, setConversations] = useState<Conversation[]>(initialConversations);
  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get("conv"));
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [search, setSearch] = useState("");
  const [profile, setProfile] = useState<ApplicantProfileLite | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);


  const selected = conversations.find((c) => c.id === selectedId) || null;

  // Sync selection when the ?conv= URL param changes (e.g. clicking a notification
  // while already on /inbox — useState initializer only runs on mount).
  const convParam = searchParams.get("conv");
  useEffect(() => {
    if (convParam && convParam !== selectedId) {
      setSelectedId(convParam);
    }
  }, [convParam]); // eslint-disable-line react-hooks/exhaustive-deps

  // If the selected conversation isn't in the list yet, fetch and add it so the
  // chat opens even when navigating straight to it from a notification.
  useEffect(() => {
    if (!selectedId) return;
    if (conversations.find((c) => c.id === selectedId)) return;
    fetch(`/api/conversations/${selectedId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((conv) => {
        if (conv?.id) {
          setConversations((prev) =>
            prev.find((c) => c.id === conv.id) ? prev : [conv, ...prev]
          );
        }
      })
      .catch(() => {});
  }, [selectedId, conversations]);

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Load messages + profile when conversation selected.
  // When selectedId becomes null we leave the stale profile in state — it's only
  // rendered inside the `selected && ...` branch below, so it's effectively invisible.
  useEffect(() => {
    if (!selectedId) return;
    setLoadingMessages(true);
    fetch(`/api/conversations/${selectedId}`)
      .then((r) => r.json())
      .then((data) => {
        setMessages(data.messages || []);
        setProfile(data.applicantProfile || null);
        setLoadingMessages(false);
      })
      .catch(() => setLoadingMessages(false));
  }, [selectedId]);

  // Re-fetch profile after a new client message so the UI shows fresh form_updates
  const refreshProfile = useCallback(async () => {
    if (!selectedId) return;
    const res = await fetch(`/api/conversations/${selectedId}`);
    if (res.ok) {
      const data = await res.json();
      setProfile(data.applicantProfile || null);
    }
  }, [selectedId]);

  // Supabase Realtime: sales-{userId} for new assignments and incoming message bumps
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`sales-${userId}`)
      .on("broadcast", { event: "conversation_assigned" }, ({ payload }) => {
        const data = payload as { conversationId: string };
        fetch(`/api/conversations/${data.conversationId}`)
          .then((r) => r.json())
          .then((conv) => {
            setConversations((prev) => {
              if (prev.find((c) => c.id === conv.id)) return prev;
              return [conv, ...prev];
            });
          });
      })
      .on("broadcast", { event: "new_message" }, ({ payload }) => {
        const data = payload as { conversationId: string };
        setConversations((prev) => {
          const updated = prev.map((c) =>
            c.id === data.conversationId ? { ...c, updatedAt: new Date().toISOString() } : c
          );
          return [...updated].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);

  // Supabase Realtime: conversation-{id} for real-time messages and AI toggle
  useEffect(() => {
    if (!selectedId) return;

    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`conversation-${selectedId}`)
      .on("broadcast", { event: "message_received" }, ({ payload }) => {
        const data = payload as Message;
        setMessages((prev) => {
          if (prev.find((m) => m.id === data.id)) return prev;
          return [...prev, data];
        });
        // Bump this conversation to top + update lastClientMessageAt for CLIENT messages
        setConversations((prev) => {
          const now = new Date().toISOString();
          const updated = prev.map((c) =>
            c.id === selectedId
              ? {
                  ...c,
                  updatedAt: now,
                  ...(data.senderType === "CLIENT" ? { lastClientMessageAt: data.createdAt } : {}),
                }
              : c
          );
          return [...updated].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        });
        // After an AI reply, the persistent profile may have new form_updates
        if (data.senderType === "AI_BOT") {
          refreshProfile();
        }
      })
      .on("broadcast", { event: "ai_toggled" }, ({ payload }) => {
        const data = payload as { aiEnabled: boolean };
        setConversations((prev) =>
          prev.map((c) => (c.id === selectedId ? { ...c, aiEnabled: data.aiEnabled } : c))
        );
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedId, refreshProfile]);

  const handleMessageSent = useCallback((msg: Message) => {
    setMessages((prev) => {
      if (prev.find((m) => m.id === msg.id)) return prev;
      return [...prev, msg];
    });
    // Bump conversation to top when salesperson sends a reply
    setConversations((prev) => {
      const now = new Date().toISOString();
      const updated = prev.map((c) => (c.id === selectedId ? { ...c, updatedAt: now } : c));
      return [...updated].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    });
  }, [selectedId]);

  const filtered = conversations.filter((c) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      c.clientName?.toLowerCase().includes(q) ||
      c.clientWaNumber.includes(q)
    );
  });

  const windowExpired = selected ? isWindowExpired(selected.lastClientMessageAt) : false;

  return (
    <div className="inbox">
      {/* LEFT: Conversation list */}
      <div className="inbox-list">
        <div className="inbox-list-header">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
            <h1 style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-0.03em" }}>
              Inbox
              <span className="count-chip tabular">{conversations.length}</span>
            </h1>
          </div>
          <div className="search-field">
            <Search size={16} />
            <input
              className="input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or number…"
              aria-label="Search conversations"
            />
          </div>
        </div>

        <div style={{ flex: 1, overflowY: "auto" }}>
          {filtered.length === 0 && (
            <EmptyState
              icon={<MessageSquare size={28} />}
              title={search ? "No matches" : "No conversations yet"}
              text={search ? "Try a different name or number." : "Chats assigned to you will appear here."}
            />
          )}
          {filtered.map((conv) => {
            const isActive = conv.id === selectedId;
            const lastMsg = conv.messages?.[0];
            return (
              <button
                key={conv.id}
                onClick={() => setSelectedId(conv.id)}
                className={`inbox-item${isActive ? " is-active" : ""}`}
              >
                <Avatar name={conv.clientName} seed={conv.clientWaNumber} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                    <span
                      className="text-truncate"
                      style={{ fontSize: 14, fontWeight: 700, color: isActive ? "var(--primary)" : "var(--text-primary)" }}
                    >
                      {conv.clientName || `+${conv.clientWaNumber}`}
                    </span>
                    <span suppressHydrationWarning className="tabular" style={{ fontSize: 11.5, color: "var(--text-muted)", flexShrink: 0 }}>
                      {timeAgo(conv.updatedAt)}
                    </span>
                  </div>
                  {lastMsg && (
                    <div className="text-truncate" style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 3 }}>
                      {lastMsg.senderType === "AI_BOT" && <span style={{ color: "var(--text-muted)" }}>Bot: </span>}
                      {lastMsg.content}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 6, marginTop: 7 }}>
                    <span className={`ai-chip ${conv.aiEnabled ? "is-on" : "is-off"}`} style={{ padding: "2px 8px", fontSize: 11 }}>
                      <Bot size={11} /> {conv.aiEnabled ? "AI" : "Manual"}
                    </span>
                    {conv.needsHumanAt && (
                      <span className="pill pill-takeover" style={{ padding: "2px 8px", fontSize: 11 }}>
                        <UserRound size={11} /> Needs you
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* CENTER: Chat */}
      {!selected ? (
        <div className="chat-pane" style={{ alignItems: "center", justifyContent: "center", background: "var(--bg)" }}>
          <EmptyState
            icon={<MessageSquare size={30} />}
            title="Pick a conversation"
            text="Select an applicant on the left to read and reply."
          />
        </div>
      ) : (
        <div className="chat-pane">
          <div className="chat-header">
            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
              <Avatar name={selected.clientName} seed={selected.clientWaNumber} />
              <div style={{ minWidth: 0 }}>
                <div className="text-truncate" style={{ fontSize: 16, fontWeight: 800, letterSpacing: "-0.02em" }}>
                  {selected.clientName || `+${selected.clientWaNumber}`}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 3 }}>
                  <span className="tabular" style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                    +{selected.clientWaNumber}
                  </span>
                  <span className={`pill ${selected.aiEnabled ? "pill-assigned" : "pill-closed"}`} style={{ padding: "2px 8px", fontSize: 11 }}>
                    {selected.aiEnabled ? <Bot size={11} /> : <Clock size={11} />}
                    {selected.aiEnabled ? "AI is handling" : "Manual mode"}
                  </span>
                </div>
              </div>
            </div>

            <SubmitApplicantButton
              conversationId={selected.id}
              profile={profile}
              onSubmitted={(care360ApplicantId) =>
                setProfile((prev) =>
                  prev
                    ? {
                        ...prev,
                        care360ApplicantId,
                        care360SubmittedAt: new Date().toISOString(),
                        lastSubmitError: null,
                      }
                    : prev
                )
              }
            />
          </div>

          <WindowExpiryBanner lastClientMessageAt={selected.lastClientMessageAt ?? null} />

          <div className="chat-scroll">
            {loadingMessages ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {[220, 300, 180, 260].map((w, i) => (
                  <span
                    key={i}
                    className="skeleton"
                    style={{ width: w, height: 44, borderRadius: 16, alignSelf: i % 2 ? "flex-end" : "flex-start" }}
                  />
                ))}
              </div>
            ) : messages.length === 0 ? (
              <EmptyState icon={<MessageSquare size={28} />} title="No messages yet" />
            ) : (
              messages.map((msg) => <MessageBubble key={msg.id} message={msg} />)
            )}
            <div ref={messagesEndRef} />
          </div>

          <ReplyBox
            conversationId={selected.id}
            clientWaNumber={selected.clientWaNumber}
            clientName={selected.clientName}
            aiEnabled={selected.aiEnabled}
            windowExpired={windowExpired}
            onMessageSent={handleMessageSent}
          />
        </div>
      )}

      {/* RIGHT: Applicant panel */}
      {selected && (
        <ApplicantInfoPanel
          conversation={selected}
          profile={profile}
          options={care360Options}
          onProfileUpdate={(updated) => setProfile(updated)}
        />
      )}
    </div>
  );
}
