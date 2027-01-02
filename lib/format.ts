// Formatters are built once: creating Intl formatters per call was the slowest part of the busy pages.
export const TZ = "Europe/London";
const GBP0 = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });
const GBP2 = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 });
const NUM = new Intl.NumberFormat("en-GB");
const YMD = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const DAY_SHORT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: TZ });
const DAY_LONG = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: TZ });
const WHEN = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TZ });

export const gbp = (n: number) => (n >= 1000 ? GBP0 : GBP2).format(n);
/** Always to the penny (tax statements and returns). */
export const gbpExact = (n: number) => GBP2.format(n);
export const num = (n: number) => NUM.format(n);
/** Calendar date in the UK (not the server's own timezone). */
export const ymd = (t: number | Date = Date.now()) => YMD.format(new Date(t));
/** A roofer's job-reference prefix: its own code ("CC" → CC-512), else the first letters of its id ("SOL-…"). */
export const jobPrefix = (o: { id: string; code?: string }) => o.code ?? o.id.slice(0, 3).toUpperCase();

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
  if (d < today) return `Overdue · ${DAY_SHORT.format(new Date(`${d}T12:00:00Z`))}`;
  return DAY_LONG.format(new Date(`${d}T12:00:00Z`));
}

export const when = (iso: string) => WHEN.format(new Date(iso));
// Exact time an order was placed (UK time) — "Sat 17 Oct, 14:32" in lists, with year and seconds on the order itself
const AT_SHORT = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
const AT_FULL = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: TZ });
const parts = (f: Intl.DateTimeFormat, iso: string) => Object.fromEntries(f.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
export const orderedAt = (iso: string) => { const p = parts(AT_SHORT, iso); return `${p.weekday} ${p.day} ${p.month}, ${p.hour}:${p.minute}`; };
export const orderedAtFull = (iso: string) => { const p = parts(AT_FULL, iso); return `${p.weekday} ${p.day} ${p.month} ${p.year} at ${p.hour}:${p.minute}:${p.second}`; };
export const dateOnly = (d: string) => DAY_LONG.format(new Date(`${d}T12:00:00Z`));
export const WINDOW: Record<string, string> = { am: "Morning", pm: "Afternoon", any: "Any time" };

/** Current time for server-rendered pages (each request renders once, so this is stable per render). */
export const clock = () => Date.now();

const NO_PLURAL = new Set(["kg"]);
/** "12 kg", "1 roll", "28 lengths" */
export const units = (n: number, unit = "") => `${num(n)} ${unit}${n === 1 || NO_PLURAL.has(unit) || !unit ? "" : unit.endsWith("s") ? "es" : "s"}`.trim();

/** "due Tomorrow", "due Fri 16 Oct" — or just "Overdue · 8 Oct" when the date has passed. */
export function dueLabel(d: string, now = Date.now()) {
  const l = dayLabel(d, now);
  return l.startsWith("Overdue") ? l : `due ${l}`;
}
