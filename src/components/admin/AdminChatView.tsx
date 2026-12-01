"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bot, Clock, Eye, MessageSquare, UserCheck } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase-client";
import { MessageBubble } from "@/components/inbox/MessageBubble";
import { ApplicantInfoPanel, type Care360Options } from "@/components/inbox/ApplicantInfoPanel";
import type { ApplicantProfileLite } from "@/components/inbox/SubmitApplicantButton";
import { Avatar, EmptyState, StatusPill } from "@/components/admin/ui";

interface Message {
  id: string;
  senderType: string;
  content: string;
  status: string;
  createdAt: string;
  isTemplate?: boolean;
  templateName?: string | null;
  templateParams?: Record<string, unknown> | null;
}

interface ConversationDetail {
  id: string;
  clientWaNumber: string;
  clientName?: string | null;
  status: string;
  aiEnabled: boolean;
  internalNotes?: string | null;
  needsHumanAt?: string | null;
  needsHumanReason?: string | null;
  care360AssigneeName?: string | null;
  assignedTo?: { id: string; name: string } | null;
  messages: Message[];
  applicantProfile: ApplicantProfileLite | null;
}

/** Read-only chat for admins: live messages and applicant details, no reply box. */
export function AdminChatView({
  conversationId,
  care360Options,
}: {
  conversationId: string;
  care360Options: Care360Options;
}) {
  const [data, setData] = useState<ConversationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const res = await fetch(`/api/conversations/${conversationId}`);
      if (cancelled) return;
      if (!res.ok) {
        setError("This conversation could not be loaded.");
        return;
      }
      setData(await res.json());
    }
    load();

    // Live updates: new messages and AI toggles, same channel the inbox uses.
    const supabase = getSupabaseClient();
    const channel = supabase
      ?.channel(`conversation-${conversationId}`)
      .on("broadcast", { event: "message_received" }, ({ payload }) => {
        const msg = payload as Message;
        setData((prev) =>
          prev && !prev.messages.some((m) => m.id === msg.id)
            ? { ...prev, messages: [...prev.messages, msg] }
            : prev
        );
        // The bot may have saved new answers — refresh the applicant panel.
        if (msg.senderType === "AI_BOT") load();
      })
      .on("broadcast", { event: "ai_toggled" }, ({ payload }) => {
        const { aiEnabled } = payload as { aiEnabled: boolean };
        setData((prev) => (prev ? { ...prev, aiEnabled } : prev));
      })
      .subscribe();

    return () => {
      cancelled = true;
      if (supabase && channel) supabase.removeChannel(channel);
    };
  }, [conversationId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [data?.messages.length]);

  // The admin shell pads its content; this view wants the full height instead.
  const frame: React.CSSProperties = {
    display: "flex",
    height: "calc(100vh - 80px)",
    overflow: "hidden",
    borderRadius: "var(--radius)",
    border: "1px solid var(--border-light)",
    boxShadow: "var(--shadow-md)",
    background: "var(--bg-card)",
  };

  const owner = data?.care360AssigneeName || data?.assignedTo?.name || null;

  return (
    <div>
      <Link href="/conversations" className="btn btn-sm btn-outline" style={{ marginBottom: 14 }}>
        <ArrowLeft size={14} /> All conversations
      </Link>

      <div style={frame} className="animate-fade-in">
        <div className="chat-pane">
          {error ? (
            <div style={{ margin: "auto" }}>
              <EmptyState icon={<MessageSquare size={30} />} title="Conversation unavailable" text={error} />
            </div>
          ) : !data ? (
            <div className="chat-scroll" style={{ gap: 14 }}>
              {[220, 300, 180, 260].map((w, i) => (
                <span
                  key={i}
                  className="skeleton"
                  style={{ width: w, height: 44, borderRadius: 16, alignSelf: i % 2 ? "flex-end" : "flex-start" }}
                />
              ))}
            </div>
          ) : (
            <>
              <div className="chat-header">
                <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                  <Avatar name={data.clientName} seed={data.clientWaNumber} />
                  <div style={{ minWidth: 0 }}>
                    <div className="text-truncate" style={{ fontSize: 16, fontWeight: 800, letterSpacing: "-0.02em" }}>
                      {data.clientName || `+${data.clientWaNumber}`}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 3, flexWrap: "wrap" }}>
                      <span className="tabular" style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                        +{data.clientWaNumber}
                      </span>
                      <StatusPill status={data.status} />
                      <span className={`pill ${data.aiEnabled ? "pill-assigned" : "pill-closed"}`} style={{ padding: "2px 8px", fontSize: 11 }}>
                        {data.aiEnabled ? <Bot size={11} /> : <Clock size={11} />}
                        {data.aiEnabled ? "AI is handling" : "Manual mode"}
                      </span>
                    </div>
                  </div>
                </div>
                <span className="pill pill-closed" style={{ padding: "5px 10px" }}>
                  <UserCheck size={12} /> {owner ?? "Unassigned"}
                </span>
              </div>

              <div className="chat-scroll">
                {data.messages.length === 0 ? (
                  <EmptyState icon={<MessageSquare size={28} />} title="No messages yet" />
                ) : (
                  data.messages.map((m) => (
                    <MessageBubble key={m.id} message={m} agentLabel={owner ?? "Agent"} />
                  ))
                )}
                <div ref={endRef} />
              </div>

              <div className="composer">
                <div className="callout callout-info" style={{ alignItems: "center" }}>
                  <Eye size={15} style={{ flexShrink: 0 }} />
                  <span>
                    <strong>View only.</strong>{" "}
                    {owner
                      ? `Only ${owner} can reply to this conversation.`
                      : "Assign this conversation to someone so they can reply."}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>

        {data && (
          <ApplicantInfoPanel
            conversation={data}
            profile={data.applicantProfile}
            options={care360Options}
            readOnly
          />
        )}
      </div>
    </div>
  );
}
