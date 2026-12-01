"use client";

import { useState, useRef } from "react";
import { Phone, FileText, CheckCircle, ClipboardList, Lock, AlertTriangle, UserRound } from "lucide-react";
import {
  ApplicantField,

  FIELD_SECTIONS,
  FIELD_LABELS,
  TITLES,
  GENDERS,
  AVAILABILITIES,
  isRequired,
  isFilled,
  missingRequired,
  progressPercent,
} from "@/lib/applicant-form";
import type { ApplicantProfileLite } from "./SubmitApplicantButton";
import { Avatar } from "@/components/admin/ui";
import { formatDate, formatDateTime } from "@/lib/dates";

export interface LookupOption {
  refId: string;
  name: string;
}

export interface Care360Options {
  branches: LookupOption[];
  nationalities: LookupOption[];
  ethnicities: LookupOption[];
  religions: LookupOption[];
}

interface Conversation {
  id: string;
  clientWaNumber: string;
  clientName?: string | null;
  aiEnabled: boolean;
  internalNotes?: string | null;
  needsHumanAt?: string | null;
  needsHumanReason?: string | null;
}

// Plain enum fields render as a fixed dropdown.
const ENUM_OPTIONS: Partial<Record<ApplicantField, { value: string; label: string }[]>> = {
  carerTitle: TITLES.map((t) => ({ value: t, label: t })),
  carerGender: GENDERS.map((g) => ({ value: g, label: g })),
  carerAvailability: AVAILABILITIES.map((a) => ({ value: a, label: a })),
  referredForJob: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }],
  hasUkDrivingLicense: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }],
  eligibleToWorkUk: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }],
  criminalRecord: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }],
  carerIsDriver: [{ value: "1", label: "Yes" }, { value: "0", label: "No" }],
};

// Care360 id fields render as a dropdown of the cached lookup, so a recruiter can
// never hand-type an id that does not exist.
const LOOKUP_FIELDS: Partial<Record<ApplicantField, keyof Care360Options>> = {
  carerBranchId: "branches",
  carerCountryId: "nationalities",
  carerEthnicGroup: "ethnicities",
  carerReligiousGroup: "religions",
};

const DATE_FIELDS = new Set<ApplicantField>(["carerDOB", "canStart"]);
const LONG_TEXT_FIELDS = new Set<ApplicantField>([
  "availabilityJson",
  "employmentHistoryDetails",
  "educationTraining",
  "carerCommunication",
  "criminalRecordDetails",
]);

export function ApplicantInfoPanel({
  conversation,
  profile,
  options,
  onProfileUpdate,
  readOnly = false,
}: {
  conversation: Conversation;
  profile: ApplicantProfileLite | null;
  options: Care360Options;
  onProfileUpdate?: (p: ApplicantProfileLite) => void;
  /** Viewing only (admin oversight): no field edits, no notes saving. */
  readOnly?: boolean;
}) {
  const [notes, setNotes] = useState(conversation.internalNotes || "");
  const [savingNotes, setSavingNotes] = useState(false);
  const [editingField, setEditingField] = useState<ApplicantField | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const savingRef = useRef(false);

  const locked = readOnly || !!profile?.care360ApplicantId;
  const formData = profile?.formData ?? {};
  const missing = missingRequired(formData);
  const percent = progressPercent(formData);

  /** Stored value → what the recruiter should see (ids become names). */
  function displayValue(key: ApplicantField): string {
    const raw = formData[key];
    if (!isFilled(raw)) return "";
    const value = String(raw);

    const lookupKey = LOOKUP_FIELDS[key];
    if (lookupKey) {
      return options[lookupKey].find((o) => o.refId === value)?.name ?? value;
    }
    const enums = ENUM_OPTIONS[key];
    if (enums) return enums.find((o) => o.value === value)?.label ?? value;
    if (DATE_FIELDS.has(key)) return formatDate(value);
    return value;
  }

  async function saveNotes() {
    setSavingNotes(true);
    await fetch(`/api/conversations/${conversation.id}/notes`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes }),
    });
    setSavingNotes(false);
  }

  function startEdit(key: ApplicantField) {
    if (locked) return;
    setFieldError(null);
    setEditingField(key);
    const current = isFilled(formData[key]) ? String(formData[key]) : "";
    setEditingValue(DATE_FIELDS.has(key) ? formatDate(current) : current);
  }

  async function handleSaveField(key: ApplicantField, value: string) {
    if (savingRef.current) return;
    savingRef.current = true;
    setEditingField(null);

    let trimmed = value.trim();
    if (!trimmed) {
      savingRef.current = false;
      return;
    }
    // Dates are edited as DD/MM/YYYY but stored as YYYY-MM-DD for Care360.
    if (DATE_FIELDS.has(key)) {
      const m = trimmed.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
      if (!m) {
        setFieldError("Please enter the date as DD/MM/YYYY.");
        savingRef.current = false;
        return;
      }
      trimmed = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    }

    try {
      const res = await fetch(`/api/conversations/${conversation.id}/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates: { [key]: trimmed } }),
      });
      const data = await res.json();
      if (res.ok) {
        onProfileUpdate?.(data.profile as ApplicantProfileLite);
      } else {
        // The server validates human edits too — surface exactly what it rejected.
        setFieldError(data.fieldErrors?.join(" ") ?? data.error ?? "Could not save");
      }
    } finally {
      savingRef.current = false;
    }
  }

  function renderInput(key: ApplicantField) {
    const base: React.CSSProperties = {
      fontSize: 12.5, padding: "5px 8px",
      border: "1px solid var(--primary)", borderRadius: 8,
      color: "var(--text-primary)", background: "#fff",
      outline: "none", maxWidth: 170, fontFamily: "inherit",
      boxShadow: "0 0 0 3px rgba(10, 86, 207, 0.12)",
    };

    const lookupKey = LOOKUP_FIELDS[key];
    const choices = lookupKey
      ? options[lookupKey].map((o) => ({ value: o.refId, label: o.name }))
      : ENUM_OPTIONS[key];

    if (choices) {
      return (
        <select
          autoFocus
          value={editingValue}
          onChange={(e) => setEditingValue(e.target.value)}
          onBlur={() => handleSaveField(key, editingValue)}
          style={base}
        >
          <option value="">Select…</option>
          {choices.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      );
    }

    if (LONG_TEXT_FIELDS.has(key)) {
      return (
        <textarea
          autoFocus
          value={editingValue}
          onChange={(e) => setEditingValue(e.target.value)}
          onBlur={() => handleSaveField(key, editingValue)}
          rows={4}
          style={{ ...base, maxWidth: 160, resize: "vertical", fontFamily: "inherit" }}
        />
      );
    }

    return (
      <input
        autoFocus
        type="text"
        inputMode={DATE_FIELDS.has(key) ? "numeric" : undefined}
        placeholder={DATE_FIELDS.has(key) ? "DD/MM/YYYY" : undefined}
        value={editingValue}
        onChange={(e) => setEditingValue(e.target.value)}
        onBlur={() => handleSaveField(key, editingValue)}
        onKeyDown={(e) => {
          if (e.key === "Enter") handleSaveField(key, editingValue);
          if (e.key === "Escape") setEditingField(null);
        }}
        style={base}
      />
    );
  }

  const displayName =
    [formData.carerForename, formData.carerSurname].filter(Boolean).join(" ") ||
    conversation.clientName ||
    "Unknown applicant";

  return (
    <aside className="info-panel">
      {/* Identity */}
      <div className="info-section" style={{ textAlign: "center", paddingTop: 26 }}>
        <Avatar
          name={displayName}
          seed={conversation.clientWaNumber}
          style={{ width: 64, height: 64, borderRadius: 20, fontSize: 22, margin: "0 auto 12px", boxShadow: "var(--shadow-lg)" }}
        />
        <div style={{ fontSize: 17, fontWeight: 800, letterSpacing: "-0.02em" }}>{displayName}</div>
        <div
          className="tabular"
          style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 6, color: "var(--text-secondary)", fontSize: 13 }}
        >
          <Phone size={13} /> +{conversation.clientWaNumber}
        </div>

        {(conversation.needsHumanAt || profile?.care360ApplicantId || profile?.lastSubmitError) && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 16, textAlign: "left" }}>
            {conversation.needsHumanAt && (
              <div className="callout callout-warning">
                <UserRound size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>Needs a human</strong>
                  {conversation.needsHumanReason && <div style={{ marginTop: 2 }}>{conversation.needsHumanReason}</div>}
                </div>
              </div>
            )}
            {profile?.care360ApplicantId && (
              <div className="callout callout-success">
                <CheckCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>Submitted to Care360</strong>
                  <div style={{ marginTop: 2 }}>
                    ID {profile.care360ApplicantId}
                    {profile.care360SubmittedAt && ` · ${formatDateTime(profile.care360SubmittedAt)}`}
                  </div>
                </div>
              </div>
            )}
            {!profile?.care360ApplicantId && profile?.lastSubmitError && (
              <div className="callout callout-danger">
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <div style={{ wordBreak: "break-word" }}>
                  <strong>Last submission failed</strong>
                  <div style={{ marginTop: 2 }}>{profile.lastSubmitError}</div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Application form */}
      {profile && (
        <div className="info-section">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
            <span className="info-label"><ClipboardList size={13} /> Application</span>
            <span
              className="tabular"
              style={{ fontSize: 13, fontWeight: 800, color: missing.length === 0 ? "var(--accent-dark)" : "var(--primary)" }}
            >
              {percent}%
            </span>
          </div>

          <div className="progress-track" style={{ marginBottom: 8 }}>
            <div className={`progress-fill${missing.length === 0 ? " is-complete" : ""}`} style={{ width: `${percent}%` }} />
          </div>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 14 }}>
            {missing.length === 0 ? "All required details collected" : `${missing.length} required detail${missing.length === 1 ? "" : "s"} still missing`}
          </div>

          {locked && !readOnly && (
            <div className="callout callout-info" style={{ marginBottom: 12, padding: "7px 10px", alignItems: "center" }}>
              <Lock size={13} /> Locked — already submitted to Care360
            </div>
          )}

          {fieldError && <div className="callout callout-danger" style={{ marginBottom: 12 }}>{fieldError}</div>}

          {FIELD_SECTIONS.map((section) => {
            // A conditional field that is not currently in play is hidden entirely,
            // matching what the applicant was actually asked.
            const visible = section.fields.filter(
              (f) => isRequired(f, formData) || isFilled(formData[f])
            );
            if (visible.length === 0) return null;

            return (
              <div key={section.title} style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-primary)", marginBottom: 4 }}>
                  {section.title}
                </div>

                {visible.map((key) => {
                  const filled = isFilled(formData[key]);
                  const editing = editingField === key;
                  const shown = displayValue(key);

                  return (
                    <div
                      key={key}
                      onClick={() => !editing && startEdit(key)}
                      className={`field-row${locked ? "" : " is-editable"}`}
                    >
                      <span style={{ fontSize: 12.5, color: "var(--text-secondary)", flexShrink: 0 }}>
                        {FIELD_LABELS[key]}
                      </span>

                      {editing ? (
                        renderInput(key)
                      ) : filled ? (
                        <span
                          title={shown}
                          className="text-truncate"
                          style={{ fontSize: 12.5, fontWeight: 700, color: "var(--text-primary)", maxWidth: 160, textAlign: "right" }}
                        >
                          {shown}
                        </span>
                      ) : locked ? (
                        <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>—</span>
                      ) : (
                        <span className="field-add">+ Add</span>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {/* Internal notes */}
      <div className="info-section" style={{ flex: 1, display: "flex", flexDirection: "column", borderBottom: "none" }}>
        <span className="info-label" style={{ marginBottom: 10 }}><FileText size={13} /> Internal notes</span>
        <textarea
          className="input"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          readOnly={readOnly}
          placeholder={readOnly ? "No notes yet." : "Private notes about this applicant…"}
          style={{ flex: 1, minHeight: 110, resize: "vertical", lineHeight: 1.5, background: readOnly ? "var(--bg-subtle)" : undefined }}
        />
        {!readOnly && (
          <button className="btn btn-outline btn-sm" onClick={saveNotes} disabled={savingNotes} style={{ marginTop: 10 }}>
            {savingNotes ? "Saving…" : "Save notes"}
          </button>
        )}
      </div>
    </aside>
  );
}
