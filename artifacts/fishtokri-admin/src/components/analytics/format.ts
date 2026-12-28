export const FTS_COLOR = "#2563EB";
export const FTW_COLOR = "#F97316";
export const GOOD = "#10B981";
export const BAD = "#EF4444";
export const NAVY = "#162B4D";

export const PALETTE = [
  "#2563EB", "#F97316", "#10B981", "#8B5CF6", "#EF4444",
  "#0EA5E9", "#F59E0B", "#EC4899", "#14B8A6", "#64748B",
];

export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WEEKDAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Display order: Monday first. Values are indexes into the Sun-first arrays from the API. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const DAYPARTS = ["Morning", "Afternoon", "Evening", "Night"];
export const DAYPART_HINT = ["5–11 AM", "11 AM–4 PM", "4–9 PM", "9 PM–5 AM"];

export const inr = (n: number | null | undefined) => `₹${Math.round(n || 0).toLocaleString("en-IN")}`;

export function inrC(n: number | null | undefined): string {
  const v = n || 0;
  const a = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (a >= 1e7) return `${sign}₹${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${sign}₹${(a / 1e5).toFixed(2)} L`;
  if (a >= 1e3) return `${sign}₹${(a / 1e3).toFixed(1)}K`;
  return `${sign}₹${Math.round(a)}`;
}

export function numC(n: number | null | undefined): string {
  const v = n || 0;
  const a = Math.abs(v);
  if (a >= 1e7) return `${(v / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${(v / 1e5).toFixed(2)} L`;
  if (a >= 1e4) return `${(v / 1e3).toFixed(1)}K`;
  return v.toLocaleString("en-IN", { maximumFractionDigits: 1 });
}

export const num = (n: number | null | undefined) => (n || 0).toLocaleString("en-IN", { maximumFractionDigits: 1 });

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthLabel(key: string, withYear = true): string {
  const [y, m] = key.split("-");
  return withYear ? `${MONTHS[Number(m) - 1]} ’${y.slice(2)}` : MONTHS[Number(m) - 1];
}
export function monthLong(key: string): string {
  const [y, m] = key.split("-");
  return `${MONTHS[Number(m) - 1]} ${y}`;
}
export function dayLabel(key: string): string {
  const [, m, d] = key.split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1]}`;
}
export function dayLong(key: string): string {
  const [y, m, d] = key.split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}
export function dateLabel(iso: string | Date | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}
export const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "AM" : "PM"}`;
export const hourShort = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "a" : "p"}`;

export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

export function daysAgo(iso: string | Date | null | undefined): string {
  if (!iso) return "—";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 60) return `${days} days ago`;
  return `${Math.round(days / 30)} months ago`;
}

/** YYYY-MM-DD in IST for a given Date. */
export function istDay(d: Date): string {
  return new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
}
export function istMonth(d: Date): string {
  return istDay(d).slice(0, 7);
}
export function lastDayOfMonth(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
export function monthsBetween(fromKey: string, toKey: string): string[] {
  const out: string[] = [];
  let [y, m] = fromKey.split("-").map(Number);
  const [ey, em] = toKey.split("-").map(Number);
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function argmax(arr: number[]): number {
  let best = 0;
  for (let i = 1; i < arr.length; i++) if (arr[i] > arr[best]) best = i;
  return arr[best] > 0 ? best : -1;
}

export function initials(name: string): string {
  const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
