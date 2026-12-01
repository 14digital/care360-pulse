"use client";

import { useState, useRef, useEffect } from "react";
import { Send, Clock, Bot } from "lucide-react";
import { AiToggle } from "./AiToggle";

interface ReplyBoxProps {
  conversationId: string;
  clientWaNumber: string;
  clientName?: string | null;
  aiEnabled: boolean;
  windowExpired: boolean;
  onMessageSent: (message: { id: string; conversationId: string; content: string; senderType: string; direction: string; status: string; createdAt: string }) => void;
}

interface Template {
  id: string;
  name: string;
  displayName: string;
  bodyText: string;
}

function parseVariables(bodyText: string): number {
  const matches = bodyText.match(/\{\{\d+\}\}/g);
  return matches ? new Set(matches).size : 0;
}

function fillTemplate(bodyText: string, vars: string[]): string {
  let result = bodyText;
  vars.forEach((v, i) => {
    result = result.replace(new RegExp(`\\{\\{${i + 1}\\}\\}`, "g"), v || `{{${i + 1}}}`);
  });
  return result;
}

function TemplatePicker({ conversationId, clientName, onMessageSent }: {
  conversationId: string;
  clientName?: string | null;
  onMessageSent: ReplyBoxProps["onMessageSent"];
}) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selected, setSelected] = useState<Template | null>(null);
  const [vars, setVars] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/templates")
      .then(r => r.json())
      .then(data => setTemplates(Array.isArray(data) ? data : []));
  }, []);

  function selectTemplate(t: Template | null) {
    if (!t) { setSelected(null); setVars([]); setError(null); return; }
    const count = parseVariables(t.bodyText);
    const prefilled = Array(count).fill("");
    // Auto-fill first variable with client name if available
    if (count >= 1 && clientName) prefilled[0] = clientName;
    setSelected(t);
    setVars(prefilled);
    setError(null);
  }

  async function sendTemplate() {
    if (!selected) return;
    const varCount = parseVariables(selected.bodyText);
    if (varCount > 0 && vars.some(v => !v.trim())) {
      setError("Please fill in all template variables");
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/messages/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId,
          content: fillTemplate(selected.bodyText, vars),
          type: "template",
          templateName: selected.name,
          templateParams: vars.filter(Boolean),
        }),
      });
      if (res.ok) {
        const msg = await res.json();
        onMessageSent(msg);
        setSelected(null);
        setVars([]);
      } else {
        const d = await res.json();
        setError(d.error || "Failed to send template");
      }
    } finally {
      setSending(false);
    }
  }

  const varCount = selected ? parseVariables(selected.bodyText) : 0;
  const preview = selected ? fillTemplate(selected.bodyText, vars) : "";

  return (
    <div className="composer">
      <div className="callout callout-warning" style={{ marginBottom: 10, alignItems: "center" }}>
        <Clock size={15} style={{ flexShrink: 0 }} />
        <span><strong>24-hour window closed.</strong> Send an approved template to re-engage.</span>
      </div>

      <select
        className="select"
        value={selected?.name || ""}
        onChange={e => {
          const t = templates.find(t => t.name === e.target.value) || null;
          selectTemplate(t);
        }}
        style={{ marginBottom: selected ? 10 : 0 }}
        aria-label="Template"
      >
        <option value="">
          {templates.length === 0 ? "No approved templates — add one in Admin → Templates" : "Select a template…"}
        </option>
        {templates.map(t => (
          <option key={t.name} value={t.name}>{t.displayName}</option>
        ))}
      </select>

      {selected && varCount > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
          {Array.from({ length: varCount }).map((_, i) => (
            <input
              key={i}
              className="input"
              value={vars[i] || ""}
              onChange={e => {
                const updated = [...vars];
                updated[i] = e.target.value;
                setVars(updated);
              }}
              placeholder={`Variable {{${i + 1}}}`}
            />
          ))}
        </div>
      )}

      {selected && (
        <div className="bubble bubble-agent" style={{ padding: "10px 14px", marginBottom: 10, fontSize: 13 }}>
          <div className="bubble-author" style={{ marginBottom: 2 }}>Preview</div>
          {preview}
        </div>
      )}

      {error && <div className="callout callout-danger" style={{ marginBottom: 10 }}>{error}</div>}

      {selected && (
        <button className="btn btn-primary" onClick={sendTemplate} disabled={sending} style={{ width: "100%" }}>
          <Send size={14} />
          {sending ? "Sending…" : "Send template"}
        </button>
      )}
    </div>
  );
}

export function ReplyBox({ conversationId, clientName, aiEnabled, windowExpired, onMessageSent }: ReplyBoxProps) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [aiOn, setAiOn] = useState(aiEnabled);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { setAiOn(aiEnabled); }, [aiEnabled]);

  async function send() {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setSending(true);
    try {
      const res = await fetch("/api/messages/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, content: trimmed, type: "text" }),
      });

      if (res.ok) {
        const msg = await res.json();
        onMessageSent(msg);
        setText("");
        textareaRef.current?.focus();
      } else {
        const err = await res.json();
        alert(err.error || "Failed to send message");
      }
    } finally {
      setSending(false);
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  // Window expired → show template picker
  if (windowExpired) {
    return <TemplatePicker conversationId={conversationId} clientName={clientName} onMessageSent={onMessageSent} />;
  }

  return (
    <div className="composer">
      {aiOn && (
        <div className="callout callout-info" style={{ marginBottom: 10, padding: "8px 12px", alignItems: "center" }}>
          <Bot size={15} style={{ flexShrink: 0 }} />
          <span>
            <strong>AI is handling this chat.</strong> Sending a message yourself still works.
          </span>
        </div>
      )}

      <div className="composer-box">
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Write a reply…"
          rows={2}
          aria-label="Message"
        />
        <div className="composer-actions">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <AiToggle conversationId={conversationId} initialValue={aiOn} onToggle={setAiOn} />
            <span className="hide-sm" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
              Enter to send · Shift+Enter for a new line
            </span>
          </div>
          <button className="btn btn-primary btn-sm" onClick={send} disabled={!text.trim() || sending}>
            <Send size={14} />
            {sending ? "Sending…" : "Send"}
          </button>
        </div>
      </div>
    </div>
  );
}
