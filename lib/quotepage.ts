// A roofer's own instant-quote page (/quote/<roofer id>), brought over from the original roofer app: the customer answers a
// few questions, sees a price range straight away from the roofer's own prices, and books a free inspection.
// Pure: safe for the browser and the server. The server works the price out again itself — never trusts the browser's.
import type { JobType, PageEstimate, QuoteMaterial, QuotePage, QuotePrices } from "./types";
import { TOWN_NAMES } from "./geo";
import { ymd } from "./format";

export const SERVICE_IDS = ["roof", "repair", "flat", "gutters", "chimney", "solar", "other"] as const;
export type ServiceId = (typeof SERVICE_IDS)[number];

export const SERVICE_INFO: Record<ServiceId, { label: string; blurb: string }> = {
  roof: { label: "New roof", blurb: "Slate or tile re-roof" },
  repair: { label: "Roof repair", blurb: "Leaks, slipped slates, ridge or flashing" },
  flat: { label: "Flat roof", blurb: "GRP fibreglass" },
  gutters: { label: "Gutters & fascias", blurb: "Cleaning or replacement" },
  chimney: { label: "Chimney removal", blurb: "Take a chimney down" },
  solar: { label: "Solar panels", blurb: "Supply and installation" },
  other: { label: "Something else", blurb: "Tell us about the job" },
};

export type Opt = readonly [value: string, label: string];
export const OPTIONS = {
  repairIssue: [["leak", "Leak or damp patch"], ["slates", "Slipped or missing slates or tiles"], ["ridge", "Ridge, valley or flashing"], ["unsure", "Not sure"]],
  flatSize: [["small", "Small: garage, porch or dormer (about 10 m²)"], ["medium", "Medium: extension (about 25 m²)"], ["large", "Large: about 45 m² or more"], ["unsure", "Not sure"]],
  gutterWork: [["clean", "Gutter cleaning"], ["replace", "New gutters"], ["replace-fascia", "New gutters and fascias"]],
  chimneys: [["1", "1 chimney"], ["2", "2 chimneys"], ["3", "3 or more"]],
  chimneyScope: [["roof-level", "Down to roof level, roof made good"], ["full", "Full removal, including inside the roof space"]],
  solarSize: [["3", "3 kW: small home, about 8 panels"], ["4", "4 kW: typical home, about 10 panels"], ["6", "6 kW: large home, about 15 panels"], ["unsure", "Not sure"]],
} as const satisfies Record<string, readonly Opt[]>;
export const optLabel = (list: readonly Opt[], v: string | undefined) => list.find(([k]) => k === v)?.[1] ?? "";

export const HOME = {
  propertyType: [["tenement", "Tenement / flat"], ["semi", "Semi or terraced"], ["detached", "Detached house"], ["bungalow", "Bungalow"]],
  homeAge: [["pre-1919", "Before 1919"], ["1919-1960", "1919 – 1960"], ["1960-2000", "1960 – 2000"], ["newer", "After 2000"]],
  listed: [["yes", "Yes"], ["no", "No"], ["unsure", "Not sure"]],
  urgency: [["urgent", "Urgent – it's leaking"], ["3-months", "Within the next 3 months"], ["pricing", "Just getting a price for now"]],
} as const satisfies Record<string, readonly Opt[]>;
type PropertyType = (typeof HOME.propertyType)[number][0];

/** What each price setting is called on the roofer's settings page, and its unit (shown beside the box). */
export const PRICE_FIELDS: { key: keyof QuotePrices; label: string; unit: string }[] = [
  { key: "repairMin", label: "Smallest repair", unit: "" },
  { key: "flatRatePerM2", label: "Flat roof", unit: "/m²" },
  { key: "flatMin", label: "Flat roof minimum job", unit: "" },
  { key: "gutterCleanFrom", label: "Gutter cleaning (average house)", unit: "" },
  { key: "gutterReplacePerM", label: "New gutters", unit: "/m" },
  { key: "fasciaPerM", label: "Fascias and soffits", unit: "/m" },
  { key: "chimneyEach", label: "Chimney removal", unit: "/chimney" },
  { key: "chimneyFullExtra", label: "Extra for full removal inside the roof space", unit: "/chimney" },
  { key: "chimneyAccess", label: "Scaffold or access for chimney work", unit: "" },
  { key: "solarPerKw", label: "Solar panels", unit: "/kW" },
];

/** Starting prices for any roofer who switches their page on (they change them after). */
export const DEFAULT_MATERIALS: QuoteMaterial[] = [
  { id: "natural-slate", label: "Natural slate", blurb: "Traditional look, lasts 100+ years", colours: ["Blue-grey", "Charcoal", "Heather"], ratePerM2: 165, kind: "slate" },
  { id: "welsh-slate", label: "Welsh slate", blurb: "Premium heritage look", colours: ["Blue-grey", "Purple", "Green"], ratePerM2: 210, kind: "slate" },
  { id: "fibre-cement-slate", label: "Fibre-cement slate", blurb: "Slate look, lower cost", colours: ["Blue-black", "Natural grey", "Brown"], ratePerM2: 105, kind: "slate" },
  { id: "clay-tile", label: "Clay tile", blurb: "Classic terracotta look", colours: ["Terracotta", "Brown", "Slate blue"], ratePerM2: 145, kind: "tile" },
  { id: "concrete-tile", label: "Concrete tile", blurb: "Durable and value-priced", colours: ["Grey", "Brown", "Red", "Black"], ratePerM2: 95, kind: "tile" },
];
export const defaultQuotePage = (on = false): QuotePage => ({
  on, minJobValue: 1500, areas: ["DG"], weeksBacklog: 8, quickJobWeeks: 3,
  prices: { repairMin: 180, flatRatePerM2: 115, flatMin: 900, gutterCleanFrom: 90, gutterReplacePerM: 42, fasciaPerM: 38, chimneyEach: 1100, chimneyFullExtra: 600, chimneyAccess: 450, solarPerKw: 1500 },
  materials: DEFAULT_MATERIALS.map((m) => ({ ...m, colours: [...m.colours] })),
});

/** The customer's answers, after checking (see parsePageQuote). */
export type PageQuoteInput = {
  name: string; phone: string; email: string; address: string; postcode: string; town: string;
  propertyType: PropertyType; homeAge: string; listed: string; urgency: PageEstimate["urgency"]; service: ServiceId;
  material?: string; colour?: string; repairIssue?: string; flatSize?: string; gutterWork?: string; chimneys?: string; chimneyScope?: string; solarSize?: string; notes?: string;
};

// ---- Pricing (the roofer's own prices, worked out by these rules) ----
const niceRound = (n: number) => (n < 1000 ? Math.round(n / 10) * 10 : Math.round(n / 100) * 100);
const GUTTER_M: Record<PropertyType, number> = { tenement: 18, semi: 22, detached: 38, bungalow: 32 };
const CLEAN_FACTOR: Record<PropertyType, number> = { tenement: 0.9, semi: 1, detached: 1.4, bungalow: 1.2 };
const FLAT_M2: Record<string, number> = { small: 10, medium: 25, large: 45, unsure: 25 };
const REPAIR_RANGE: Record<string, [number, number]> = { slates: [1, 3], leak: [1.4, 4], ridge: [1.6, 5], unsure: [1.2, 4.5] }; // multiples of the smallest repair
/** The system size (kW) for each answer to "What size system?" ("Not sure" is priced as a typical 4 kW). */
export const SOLAR_KW: Record<string, number> = { "3": 3, "4": 4, "6": 6, unsure: 4 };
/** Typical pitched roof area (m²) when it can't be measured from the air. */
export const ROOF_M2: Record<PropertyType, number> = { tenement: 90, semi: 85, detached: 130, bungalow: 140 };

export type Price = { low: number; high: number; basis: string };

/** What a price is worked out from: the quote's answers (contact details aren't needed). */
export type PriceInput = Pick<PageQuoteInput, "service" | "propertyType" | "homeAge" | "listed"> & Partial<PageQuoteInput>;
/**
 * Price range for a job. `roofM2` is only used for new roofs: `measured` says where it came from (true: from the air;
 * "customer": their own measurements; false: a typical size). Null = "something else": needs a look first.
 */
export function priceRange(q: PriceInput, p: QuotePage, roofM2: number, measured: boolean | "customer" = false): Price | null {
  const r = p.prices;
  const tenement = q.propertyType === "tenement";
  const listed = q.listed === "yes" ? 1.15 : 1;
  const range = (base: number, lo = 0.9, hi = 1.2) => ({ low: niceRound(base * lo), high: niceRound(base * hi) });
  switch (q.service) {
    case "roof": {
      const m = p.materials.find((x) => x.id === q.material);
      if (!m) return null;
      let base = roofM2 * m.ratePerM2;
      if (tenement) base *= 1.15; // scaffold / access
      if (q.homeAge === "pre-1919") base *= 1.1; // timber repairs, lead work
      base = Math.max(base * listed, p.minJobValue);
      return { ...range(base), basis: `about ${roofM2} m² (${measured === "customer" ? "from your measurements" : measured ? "measured" : "estimated"})` };
    }
    case "repair": {
      const [a, b] = REPAIR_RANGE[q.repairIssue ?? "unsure"] ?? REPAIR_RANGE.unsure;
      const f = (tenement ? 1.15 : 1) * listed;
      return { low: niceRound(r.repairMin * a * f), high: niceRound(r.repairMin * b * f), basis: "repairs vary, so this is a wide range" };
    }
    case "flat": {
      const m2 = FLAT_M2[q.flatSize ?? "unsure"] ?? 25;
      return { ...range(Math.max(m2 * r.flatRatePerM2 * (tenement ? 1.15 : 1), r.flatMin)), basis: `about ${m2} m² of GRP flat roof` };
    }
    case "gutters": {
      if (q.gutterWork === "clean") return { ...range(r.gutterCleanFrom * CLEAN_FACTOR[q.propertyType], 0.9, 1.3), basis: "gutter cleaning" };
      const metres = GUTTER_M[q.propertyType];
      const perM = r.gutterReplacePerM + (q.gutterWork === "replace-fascia" ? r.fasciaPerM : 0);
      return { ...range(metres * perM * (tenement ? 1.3 : 1) * listed), basis: `about ${metres} m of ${q.gutterWork === "replace-fascia" ? "gutter and fascia" : "gutter"}` };
    }
    case "chimney": {
      const n = Number(q.chimneys) || 1;
      const each = r.chimneyEach + (q.chimneyScope === "full" ? r.chimneyFullExtra : 0);
      const base = (n * each + r.chimneyAccess) * (q.homeAge === "pre-1919" ? 1.1 : 1) * listed * (tenement ? 1.1 : 1);
      return { ...range(base, 0.9, 1.25), basis: `${n === 3 ? "3 or more" : n} chimney${n === 1 ? "" : "s"}` };
    }
    case "solar": {
      const kw = SOLAR_KW[q.solarSize ?? "unsure"] ?? 4;
      return { ...range(kw * r.solarPerKw, 0.85, 1.25), basis: `about ${kw} kW (around ${Math.round(kw * 2.5)} panels)` };
    }
    default:
      return null;
  }
}

export function inArea(postcode: string, areas: string[]) {
  const letters = postcode.trim().toUpperCase().split(/\s+/)[0]?.match(/^[A-Z]+/)?.[0] ?? "";
  return areas.map((a) => a.trim().toUpperCase()).includes(letters);
}

/** Small jobs use the shorter wait; new roofs, flat roofs and solar the main backlog. Never before the crew's first free day. */
export function earliestStart(service: ServiceId, p: QuotePage, freeDay: string, now = Date.now()) {
  const weeks = ["repair", "gutters", "chimney"].includes(service) ? p.quickJobWeeks : p.weeksBacklog;
  const byBacklog = ymd(now + weeks * 7 * 86_400_000);
  return byBacklog > freeDay ? byBacklog : freeDay;
}

/** The network job type for the roofer's Jobs list. */
export function jobTypeFor(q: Pick<PageQuoteInput, "service" | "material">, p: QuotePage): JobType {
  switch (q.service) {
    case "roof": return p.materials.find((m) => m.id === q.material)?.kind === "tile" ? "retile" : "reslate";
    case "solar": return "solar";
    case "other": return "other";
    default: return q.service;
  }
}

/** One short line about the job, for messages and the roofer's Enquiries. */
export function detailsLine(q: PageQuoteInput, p: QuotePage) {
  switch (q.service) {
    case "roof": { const m = p.materials.find((x) => x.id === q.material); return `${m?.label ?? "New roof"}${q.colour ? ` (${q.colour})` : ""}`; }
    case "repair": return optLabel(OPTIONS.repairIssue, q.repairIssue);
    case "flat": return optLabel(OPTIONS.flatSize, q.flatSize).split(":")[0];
    case "gutters": return optLabel(OPTIONS.gutterWork, q.gutterWork);
    case "chimney": return `${optLabel(OPTIONS.chimneys, q.chimneys)}, ${optLabel(OPTIONS.chimneyScope, q.chimneyScope).split(",")[0].toLowerCase()}`;
    case "solar": return optLabel(OPTIONS.solarSize, q.solarSize).split(":")[0];
    default: return (q.notes ?? "").slice(0, 120);
  }
}

// ---- Checking what the browser sent ----
export const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/i;
export const formatPostcode = (pc: string) => { const c = pc.replace(/\s+/g, "").toUpperCase(); return c.length > 3 ? `${c.slice(0, -3)} ${c.slice(-3)}` : c; };
/** UK phone → "07700900123", or null. Accepts +44 / 0044 / spaces / dashes / brackets. */
export function normalisePhone(v: unknown): string | null {
  if (typeof v !== "string") return null;
  let p = v.replace(/[\s\-().]/g, "");
  if (p.startsWith("+44")) p = "0" + p.slice(3);
  else if (p.startsWith("0044")) p = "0" + p.slice(4);
  return /^0(?:7\d{9}|[1238]\d{8,9})$/.test(p) ? p : null;
}
export const validEmail = (e: string) => e.length <= 254 && /^[^\s@<>,;:"]{1,64}@[^\s@<>,;:"]{1,190}\.[A-Za-z]{2,}$/.test(e);
const c = String.fromCharCode;
const CONTROL = new RegExp(`[${c(0)}-${c(31)}${c(127)}${c(0x2028)}${c(0x2029)}]`, "g");
/** No control characters (nothing can add lines to a text or email), squashed spaces, capped length. */
export const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(CONTROL, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

type Bad = { ok: false; field: string; error: string };
/** Check untrusted answers and build the input from a whitelist (nothing else gets through). */
export function parsePageQuote(raw: unknown, p: QuotePage): { ok: true; value: PageQuoteInput } | Bad {
  const f = (field: string, error: string): Bad => ({ ok: false, field, error });
  if (!raw || typeof raw !== "object") return f("body", "Invalid request.");
  const v = raw as Record<string, unknown>;
  const pick = <T extends readonly Opt[]>(k: string, list: T) => (typeof v[k] === "string" && list.some(([x]) => x === v[k]) ? (v[k] as T[number][0]) : null);
  const address = clean(v.address, 160);
  if (address.length < 3) return f("address", "Please enter the property address.");
  const pc = clean(v.postcode, 12);
  if (!UK_POSTCODE.test(pc)) return f("postcode", "Please enter a valid UK postcode.");
  const town = typeof v.town === "string" && TOWN_NAMES.includes(v.town) ? v.town : "";
  if (!town) return f("town", "Please choose the nearest town.");
  const service = (SERVICE_IDS as readonly string[]).includes(v.service as string) ? (v.service as ServiceId) : null;
  if (!service) return f("service", "Please choose what you need.");
  const propertyType = pick("propertyType", HOME.propertyType);
  if (!propertyType) return f("propertyType", "Please choose the property type.");
  const homeAge = pick("homeAge", HOME.homeAge);
  if (!homeAge) return f("homeAge", "Please choose how old the home is.");
  const listed = pick("listed", HOME.listed);
  if (!listed) return f("listed", "Please say whether the property is listed.");
  const urgency = pick("urgency", HOME.urgency);
  if (!urgency) return f("urgency", "Please tell us how soon you need it.");
  const detail: Partial<PageQuoteInput> = {};
  const need = (k: keyof typeof OPTIONS, msg: string): Bad | null => { const x = pick(k, OPTIONS[k]); if (!x) return f(k, msg); (detail as Record<string, string>)[k] = x; return null; };
  let err: Bad | null = null;
  if (service === "roof") {
    const m = p.materials.find((x) => x.id === v.material);
    if (!m) return f("material", "Please choose a roof material.");
    detail.material = m.id;
    detail.colour = typeof v.colour === "string" && m.colours.includes(v.colour) ? v.colour : m.colours[0];
  } else if (service === "repair") err = need("repairIssue", "Please tell us what the problem is.");
  else if (service === "flat") err = need("flatSize", "Please choose the size of the flat roof.");
  else if (service === "gutters") err = need("gutterWork", "Please choose the gutter work you need.");
  else if (service === "chimney") err = need("chimneys", "Please choose how many chimneys.") ?? need("chimneyScope", "Please choose how much to remove.");
  else if (service === "solar") err = need("solarSize", "Please choose a system size.");
  else {
    const notes = clean(v.notes, 300);
    if (notes.length < 5) return f("notes", "Please tell us a little about the job (at least a few words).");
    detail.notes = notes;
  }
  if (err) return err;
  const name = clean(v.name, 80);
  if (name.length < 2) return f("name", "Please enter your name.");
  const phone = normalisePhone(v.phone);
  if (!phone) return f("phone", "Please enter a UK phone number, for example 07700 900123.");
  const email = clean(v.email, 254);
  if (!validEmail(email)) return f("email", "Please enter a valid email address.");
  if (v.consent !== true) return f("consent", "Please tick the box so we can contact you.");
  return { ok: true, value: { name, phone, email, address, postcode: formatPostcode(pc), town, propertyType, homeAge, listed, urgency, service, ...detail } };
}

/** Check a roofer's settings form (owner/office). Returns the cleaned settings or the first problem. */
export function parseQuotePageSettings(raw: unknown, before: QuotePage): { ok: true; value: QuotePage } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Invalid settings." };
  const v = raw as Record<string, unknown>;
  const money = (x: unknown, max = 100_000) => (typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= max ? Math.round(x) : null);
  const prices = { ...before.prices };
  const rp = (v.prices ?? {}) as Record<string, unknown>;
  for (const { key, label } of PRICE_FIELDS) { const n = money(rp[key]); if (n === null || n === 0) return { ok: false, error: `Enter a price for “${label}”.` }; prices[key] = n; }
  const rates = (v.rates ?? {}) as Record<string, unknown>;
  const materials = before.materials.map((m) => { const n = money(rates[m.id], 2000); return { ...m, ratePerM2: n && n > 0 ? n : m.ratePerM2 }; });
  const areas = (Array.isArray(v.areas) ? v.areas : []).map((a) => String(a).trim().toUpperCase()).filter((a) => /^[A-Z]{1,2}$/.test(a)).slice(0, 12);
  if (!areas.length) return { ok: false, error: "Add at least one postcode area you cover, e.g. DG." };
  const weeks = (x: unknown) => (typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 52 ? x : null);
  const weeksBacklog = weeks(v.weeksBacklog), quickJobWeeks = weeks(v.quickJobWeeks), minJobValue = money(v.minJobValue);
  if (weeksBacklog === null || quickJobWeeks === null) return { ok: false, error: "Weeks booked ahead must be between 0 and 52." };
  if (minJobValue === null) return { ok: false, error: "Enter the smallest new-roof job." };
  return { ok: true, value: { ...before, on: v.on === true, paused: v.paused === true, areas: [...new Set(areas)], weeksBacklog, quickJobWeeks, minJobValue, prices, materials } };
}

// ---- Free inspection slots ----
export const SLOTS = ["09:00", "10:30", "13:00", "14:30", "16:00"];
/** The moment a UK local day + time happens (handles summer time). */
export function londonTime(day: string, time: string): number {
  const guess = Date.parse(`${day}T${time}:00Z`);
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(guess)).split(":").map(Number);
  const [th, tm] = time.split(":").map(Number);
  let diff = h * 60 + m - (th * 60 + tm);
  if (diff > 720) diff -= 1440;
  if (diff < -720) diff += 1440;
  return guess - diff * 60_000;
}
/** The next 8 weekdays a customer can pick, starting two days from now. */
export function inspectionDays(now = Date.now()): string[] {
  const out: string[] = [];
  for (let t = now + 2 * 86_400_000; out.length < 8; t += 86_400_000) {
    const d = ymd(t);
    const wd = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (wd !== 0 && wd !== 6) out.push(d);
  }
  return out;
}
/** Why a slot can't be booked, or null if it's fine (at least 2 h notice, weekday, within 90 days, one of the times). */
export function slotProblem(day: unknown, time: unknown, now = Date.now()): string | null {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T12:00:00Z`))) return "Pick a day.";
  if (typeof time !== "string" || !SLOTS.includes(time)) return "Pick a time.";
  const wd = new Date(`${day}T12:00:00Z`).getUTCDay();
  if (wd === 0 || wd === 6) return "Please choose a weekday.";
  const at = londonTime(day, time);
  if (at < now + 2 * 3_600_000) return "That time has passed or is too soon. Please pick a later slot.";
  if (at > now + 90 * 86_400_000) return "We can only book about three months ahead.";
  return null;
}

/** A roofer's page settings (their own, or the starting prices if they've never opened the settings). */
export const pageOf = (org: { quotePage?: QuotePage }): QuotePage => org.quotePage ?? defaultQuotePage(false);

/** Inspection times this roofer already has booked (ISO), so the picker can grey them out. */
export function takenSlots(requests: { offers: { rooferId: string; status: string; visitAt?: string }[]; status: string }[], rooferId: string, now = Date.now()): string[] {
  const out = new Set<string>();
  for (const r of requests) {
    if (r.status === "cancelled") continue;
    for (const o of r.offers) if (o.rooferId === rooferId && o.status === "accepted" && o.visitAt && Date.parse(o.visitAt) > now) out.add(new Date(o.visitAt).toISOString());
  }
  return [...out];
}
