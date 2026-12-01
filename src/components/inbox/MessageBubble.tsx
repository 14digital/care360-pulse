import { Bot, User, ExternalLink, Video } from "lucide-react";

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

export function MessageBubble({ message, agentLabel = "You" }: { message: Message; agentLabel?: string }) {
  const time = new Date(message.createdAt).toLocaleTimeString("en-US", {
    hour: "2-digit", minute: "2-digit", hour12: true,
  });

  // Safely extract template data regardless of serialization shape
  const rawParams = message.templateParams as
    | { buttonUrl?: unknown; cvs?: unknown }
    | null
    | undefined;

  const invoiceUrl =
    message.templateName === "invoice_alert" &&
    typeof rawParams?.buttonUrl === "string"
      ? rawParams.buttonUrl
      : null;

  const cvs =
    message.templateName === "cv_share" && Array.isArray(rawParams?.cvs)
      ? (rawParams.cvs as Array<{ name?: unknown; url?: unknown; videoUrl?: unknown }>)
          .filter((c) => typeof c?.name === "string" && typeof c?.url === "string")
          .map((c) => ({
            name: c.name as string,
            url: c.url as string,
            videoUrl: typeof c.videoUrl === "string" && c.videoUrl ? c.videoUrl : null,
          }))
      : null;

  // SYSTEM — centered pill
  if (message.senderType === "SYSTEM") {
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: "8px 0" }}>
        <span
          style={{
            fontSize: 11.5, fontWeight: 500, color: "var(--text-secondary)",
            background: "rgba(255,255,255,0.9)", border: "1px solid var(--border-light)",
            borderRadius: 99, padding: "4px 14px", boxShadow: "var(--shadow-xs)",
          }}
        >
          {message.content}
        </span>
      </div>
    );
  }

  // CLIENT (applicant) — right-aligned, white card
  if (message.senderType === "CLIENT") {
    return (
      <div className="animate-fade-in" style={{ display: "flex", justifyContent: "flex-end", padding: "4px 0" }}>
        <div style={{ maxWidth: "68%", display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
          <div className="bubble bubble-client">{message.content}</div>
          <div className="bubble-meta">{time}</div>
        </div>
      </div>
    );
  }

  // AI_BOT — left-aligned, brand gradient
  if (message.senderType === "AI_BOT") {
    return (
      <div className="animate-fade-in" style={{ display: "flex", gap: 10, padding: "4px 0", alignItems: "flex-end" }}>
        <div className="avatar avatar-sm" style={{ background: "var(--gradient-primary)", marginBottom: 20 }}>
          <Bot size={15} />
        </div>
        <div style={{ maxWidth: "68%" }}>
          <div className="bubble-author">AI Assistant</div>
          <div className="bubble bubble-ai">{message.content}</div>
          <div className="bubble-meta">{time}</div>
        </div>
      </div>
    );
  }

  // SALES_PERSON — left-aligned, teal card
  return (
    <div className="animate-fade-in" style={{ display: "flex", gap: 10, padding: "4px 0", alignItems: "flex-end" }}>
      <div className="avatar avatar-sm" style={{ background: "var(--gradient-accent)", marginBottom: 20 }}>
        <User size={15} />
      </div>
      <div style={{ maxWidth: "68%" }}>
        <div className="bubble-author">{agentLabel}</div>
        <div className="bubble bubble-agent">
          {cvs ? (
            <>
              <div style={{ padding: "11px 15px 6px", fontSize: 14, color: "var(--text-primary)", lineHeight: 1.5 }}>
                Hello! Here are the CVs:
              </div>
              <div style={{ padding: "0 8px 8px", display: "flex", flexDirection: "column", gap: 6 }}>
                {cvs.map((cv, i) => (
                  <div key={i} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <a
                      href={cv.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-sm btn-secondary"
                      style={{ justifyContent: "flex-start", background: "#fff" }}
                    >
                      <ExternalLink size={13} style={{ flexShrink: 0 }} />
                      <span className="text-truncate">{cv.name}</span>
                    </a>
                    {cv.videoUrl && (
                      <a
                        href={cv.videoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-sm"
                        style={{ justifyContent: "flex-start", background: "#fff6e5", color: "#a35b06" }}
                      >
                        <Video size={12} style={{ flexShrink: 0 }} />
                        <span>Watch Video</span>
                      </a>
                    )}
                  </div>
                ))}
              </div>
              <div style={{ padding: "0 15px 11px", fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.5 }}>
                Please let us know which candidate you&apos;d like to proceed with.
              </div>
            </>
          ) : (
            <>
              <div style={{ padding: "11px 15px" }}>{message.content}</div>
              {invoiceUrl && (
                <a
                  href={invoiceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                    padding: "9px 14px", borderTop: "1px solid #cfeee8",
                    background: "rgba(255,255,255,0.7)", color: "var(--primary)",
                    fontSize: 13, fontWeight: 600, textDecoration: "none",
                  }}
                >
                  <ExternalLink size={13} />
                  View Invoice
                </a>
              )}
            </>
          )}
        </div>
        <div className="bubble-meta">{time}</div>
      </div>
    </div>
  );
}
