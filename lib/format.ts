export const gbp = (n: number) => n.toLocaleString("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: n >= 1000 ? 0 : 2 });
export const num = (n: number) => n.toLocaleString("en-GB");
export const TZ = "Europe/London";
/** Calendar date in the UK (not the server's own timezone). */
export const ymd = (t: number | Date = Date.now()) => new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });

export function ago(iso: string, now = Date.now()) {
  const m = Math.round((now - Date.parse(iso)) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

export function dayLabel(d: string, now = Date.now()) {
  const today = ymd(now);
  const tomorrow = ymd(now + 86_400_000);
  if (d === today) return "Today";
  if (d === tomorrow) return "Tomorrow";
  if (d < today) return `Overdue · ${new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: TZ })}`;
  return new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: TZ });
}

export const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TZ });
export const WINDOW: Record<string, string> = { am: "Morning", pm: "Afternoon", any: "Any time" };

/** Current time for server-rendered pages (each request renders once, so this is stable per render). */
export const clock = () => Date.now();

const NO_PLURAL = new Set(["kg"]);
/** "12 kg", "1 roll", "28 lengths" */
export const units = (n: number, unit = "") => `${num(n)} ${unit}${n === 1 || NO_PLURAL.has(unit) || !unit ? "" : unit.endsWith("s") ? "es" : "s"}`.trim();
