"use client";

import { useState } from "react";
import { Bot } from "lucide-react";

interface AiToggleProps {
  conversationId: string;
  initialValue: boolean;
  onToggle?: (value: boolean) => void;
}

export function AiToggle({ conversationId, initialValue, onToggle }: AiToggleProps) {
  const [enabled, setEnabled] = useState(initialValue);
  const [loading, setLoading] = useState(false);

  async function toggle() {
    setLoading(true);
    try {
      const res = await fetch(`/api/conversations/${conversationId}/ai-toggle`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aiEnabled: !enabled }),
      });
      if (res.ok) {
        setEnabled(!enabled);
        onToggle?.(!enabled);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      onClick={toggle}
      disabled={loading}
      title={enabled ? "AI is handling this conversation — click to take over" : "AI is off — click to re-enable"}
      className={`ai-chip ${enabled ? "is-on" : "is-off"}`}
      style={{ border: enabled ? "none" : undefined, cursor: loading ? "progress" : "pointer", opacity: loading ? 0.6 : 1, fontFamily: "inherit", padding: "6px 12px" }}
    >
      <Bot size={14} />
      {enabled ? "AI On" : "AI Off"}
    </button>
  );
}
