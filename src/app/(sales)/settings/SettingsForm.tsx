"use client";

import { useState } from "react";
import { KeyRound, CheckCircle, AlertCircle, Eye, EyeOff } from "lucide-react";

export function SettingsForm() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    if (newPassword !== confirmPassword) {
      setError("New passwords do not match");
      return;
    }
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters");
      return;
    }

    setSaving(true);
    const res = await fetch("/api/auth/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword }),
    });

    if (res.ok) {
      setSuccess(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } else {
      const d = await res.json();
      setError(d.error || "Failed to change password");
    }
    setSaving(false);
  }

  const labelStyle = {
    fontSize: 13, fontWeight: 600, color: "var(--text-secondary)",
    display: "block" as const, marginBottom: 6,
  };
  const eyeStyle: React.CSSProperties = {
    position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)",
    background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", display: "flex",
  };
  const incomplete = !currentPassword || !newPassword || !confirmPassword;

  return (
    <div className="card animate-fade-in" style={{ padding: 0, overflow: "hidden" }}>
      <div className="card-header">
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="stat-icon" style={{ width: 38, height: 38, borderRadius: 12, background: "var(--gradient-primary)" }}>
            <KeyRound size={18} />
          </span>
          <div>
            <div className="card-title">Change password</div>
            <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 2 }}>Used to sign in to Pulse</div>
          </div>
        </div>
      </div>

      <form onSubmit={changePassword} style={{ display: "flex", flexDirection: "column", gap: 16, padding: 22 }}>
        <div>
          <label style={labelStyle}>Current password</label>
          <div style={{ position: "relative" }}>
            <input
              className="input"
              type={showCurrent ? "text" : "password"}
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              required
              style={{ paddingRight: 42 }}
            />
            <button type="button" onClick={() => setShowCurrent(!showCurrent)} style={eyeStyle} aria-label="Show password">
              {showCurrent ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <div>
          <label style={labelStyle}>New password</label>
          <div style={{ position: "relative" }}>
            <input
              className="input"
              type={showNew ? "text" : "password"}
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              required
              placeholder="Minimum 8 characters"
              style={{ paddingRight: 42 }}
            />
            <button type="button" onClick={() => setShowNew(!showNew)} style={eyeStyle} aria-label="Show password">
              {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <div>
          <label style={labelStyle}>Confirm new password</label>
          <input
            className="input"
            type="password"
            value={confirmPassword}
            onChange={e => setConfirmPassword(e.target.value)}
            required
          />
        </div>

        {error && (
          <div className="callout callout-danger" style={{ alignItems: "center" }}>
            <AlertCircle size={15} /> {error}
          </div>
        )}

        {success && (
          <div className="callout callout-success" style={{ alignItems: "center" }}>
            <CheckCircle size={15} /> Password changed successfully
          </div>
        )}

        <button type="submit" className="btn btn-primary" disabled={saving || incomplete}>
          {saving ? "Updating…" : "Update password"}
        </button>
      </form>
    </div>
  );
}
