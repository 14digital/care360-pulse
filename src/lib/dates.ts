// UK display formats used across the app: dates are always DD/MM/YYYY.
// Storage stays ISO (YYYY-MM-DD) — that is what Care360's API expects.

const ISO_DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (n: number) => String(n).padStart(2, "0");

/** DD/MM/YYYY. A bare "YYYY-MM-DD" is formatted as written (no timezone shift). */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "";
  if (typeof value === "string") {
    const m = value.trim().match(ISO_DATE_ONLY);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  }
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return typeof value === "string" ? value : "";
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** DD/MM/YYYY, HH:MM (24-hour). */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return "";
  return `${formatDate(d)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "Tuesday, 01/12/2026" — for headers that read better with the weekday. */
export function formatDayAndDate(value: Date = new Date()): string {
  const weekday = value.toLocaleDateString("en-GB", { weekday: "long" });
  return `${weekday}, ${formatDate(value)}`;
}
