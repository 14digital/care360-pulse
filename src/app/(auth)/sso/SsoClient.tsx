"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getSession, signIn } from "next-auth/react";
import { ShieldAlert } from "lucide-react";

/**
 * Landing page for "Open in Pulse" from Care360: /sso?token=<signed JWT>.
 * Exchanges the one-time token for a Pulse session, then sends the user to
 * their workspace. The token is stripped from the address bar immediately.
 */
export function SsoClient() {
  const params = useSearchParams();
  // Read once: the effect below removes the token from the URL.
  const [token] = useState(() => params.get("token"));
  const [error, setError] = useState<string | null>(
    token ? null : "This link is missing its sign-in token. Open Pulse again from Care360."
  );
  const started = useRef(false);

  useEffect(() => {
    if (started.current || !token) return; // tokens are single-use; never submit twice
    started.current = true;
    window.history.replaceState(null, "", "/sso");

    (async () => {
      const result = await signIn("care360-sso", { token, redirect: false });
      if (!result || result.error) {
        setError("This sign-in link has expired or was already used. Open Pulse again from Care360.");
        return;
      }
      const session = await getSession();
      const role = (session?.user as { role?: string } | undefined)?.role;
      window.location.replace(role === "ADMIN" ? "/dashboard" : "/inbox");
    })();
  }, [token]);

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: 24,
        background:
          "radial-gradient(900px 400px at 50% -10%, rgba(10,86,207,0.12), transparent 60%), var(--bg)",
      }}
    >
      <div className="card animate-fade-in" style={{ padding: "36px 32px", maxWidth: 420, width: "100%", textAlign: "center" }}>
        {error ? (
          <>
            <div
              className="empty-state-icon"
              style={{ color: "var(--danger)", background: "var(--danger-light)", borderColor: "#fbd3d3", animation: "none" }}
            >
              <ShieldAlert size={30} />
            </div>
            <div className="empty-state-title">Couldn&apos;t sign you in</div>
            <p className="empty-state-text">{error}</p>
          </>
        ) : (
          <>
            <div
              style={{
                width: 56,
                height: 56,
                margin: "0 auto 18px",
                borderRadius: "50%",
                border: "4px solid var(--primary-100)",
                borderTopColor: "var(--primary)",
                animation: "spin 0.8s linear infinite",
              }}
              aria-hidden
            />
            <div className="empty-state-title">Signing you in from Care360…</div>
            <p className="empty-state-text">Opening your WhatsApp conversations.</p>
          </>
        )}
      </div>
    </div>
  );
}
