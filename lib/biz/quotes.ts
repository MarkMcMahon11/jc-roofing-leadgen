// Comparing roofers' quotes on a homeowner's quote request: checking what a roofer sends, and the side-by-side view
// (best value highlighted, never pre-chosen — the homeowner decides).
import type { Db, Org, Quote, RequestOffer, ServiceRequest } from "../types";
import { ymd } from "../format";

export type QuoteInput = { price: number; vatIncluded: boolean; includes: string; startBy: string; days: number; guaranteeYears: number; validDays: number; note?: string };
const DAY = 86_400_000;
/** Add whole calendar days to a UK date (no 23/25-hour clock-change drift). */
export const addDaysUK = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`));

/** Check a roofer's quote; returns an error the roofer sees, or the cleaned quote fields. */
export function checkQuote(q: QuoteInput, now: number): { error: string } | { quote: Omit<Quote, "at" | "by"> } {
  if (!q || typeof q !== "object") return { error: "Fill in the quote." };
  const price = Math.round(Number(q.price) * 100) / 100;
  if (!Number.isFinite(price) || price < 50 || price > 500_000) return { error: "Enter the price (£50 to £500,000)." };
  const includes = typeof q.includes === "string" ? q.includes.trim().slice(0, 800) : "";
  if (includes.length < 10) return { error: "Say what the price includes (at least a short sentence)." };
  const today = ymd(now);
  if (typeof q.startBy !== "string" || !isDate(q.startBy) || q.startBy < today || q.startBy > addDaysUK(today, 180)) return { error: "Pick the earliest start date (in the next 6 months)." };
  const days = Math.round(Number(q.days));
  if (!Number.isFinite(days) || days < 1 || days > 60) return { error: "Days on site must be 1 to 60." };
  const blank = (x: unknown) => x == null || String(x).trim() === "";
  if (blank(q.guaranteeYears)) return { error: "Enter the guarantee in years (0 if none)." };
  const guaranteeYears = Math.round(Number(q.guaranteeYears));
  if (!Number.isFinite(guaranteeYears) || guaranteeYears < 0 || guaranteeYears > 30) return { error: "Guarantee must be 0 to 30 years." };
  const validDays = Math.round(Number(q.validDays));
  if (!Number.isFinite(validDays) || validDays < 7 || validDays > 90) return { error: "The quote must be valid for 7 to 90 days." };
  const note = typeof q.note === "string" ? q.note.trim().slice(0, 400) || undefined : undefined;
  return { quote: { price, vatIncluded: q.vatIncluded === true, includes, startBy: q.startBy, days, guaranteeYears, validUntil: addDaysUK(today, validDays), ...(note ? { note } : {}) } };
}

/** Price ex VAT for the roofer's own job records. */
export const exVat = (q: Pick<Quote, "price" | "vatIncluded">) => (q.vatIncluded ? Math.round((Math.round(q.price * 100) * 10) / 12) / 100 : q.price); // in whole pence, so half-pennies round up
export const quoteLive = (q: Quote, now: number) => q.validUntil >= ymd(now);

export type QuoteCard = {
  rooferId: string; name: string; short: string; color: string; phone: string; town: string; logo?: Org["logo"];
  jobsDone: number; guarantees: number;
  quote: Quote; live: boolean; outcome?: RequestOffer["outcome"];
  tags: ("Lowest price" | "Soonest start" | "Longest guarantee" | "Quickest job")[];
};

/** The homeowner's comparison: every quote in, with highlights for the best on each measure (only among live quotes). */
export function compareQuotes(db: Db, req: ServiceRequest, now: number): { cards: QuoteCard[]; waiting: string[] } {
  const done = new Map<string, { n: number; g: number }>();
  for (const j of db.jobs) if (j.status === "complete") { const d = done.get(j.rooferId) ?? { n: 0, g: 0 }; d.n++; if (j.guarantee) d.g++; done.set(j.rooferId, d); }
  const cards: QuoteCard[] = req.offers.filter((o) => o.quote && o.status === "accepted").map((o) => {
    const r = db.orgs.find((x) => x.id === o.rooferId);
    return {
      rooferId: o.rooferId, name: r?.name.replace(" (demo)", "") ?? "", short: r?.short ?? "", color: r?.color ?? "#64748b", logo: r?.logo, phone: r?.phone ?? "", town: r?.town ?? "",
      jobsDone: done.get(o.rooferId)?.n ?? 0, guarantees: done.get(o.rooferId)?.g ?? 0,
      quote: o.quote!, live: quoteLive(o.quote!, now), outcome: o.outcome, tags: [],
    };
  });
  const live = cards.filter((c) => c.live);
  if (live.length > 1) {
    const best = (pick: (c: QuoteCard) => number, tag: QuoteCard["tags"][number], high = false) => {
      const vals = live.map(pick);
      const b = high ? Math.max(...vals) : Math.min(...vals);
      if (vals.every((v) => v === b)) return; // all the same — nothing stands out
      for (const c of live) if (pick(c) === b) c.tags.push(tag);
    };
    best((c) => c.quote.price, "Lowest price");
    best((c) => Date.parse(`${c.quote.startBy}T12:00:00Z`), "Soonest start");
    best((c) => c.quote.guaranteeYears, "Longest guarantee", true);
    best((c) => c.quote.days, "Quickest job");
  }
  const waiting = req.offers.filter((o) => (o.status === "sent" || o.status === "accepted") && !o.quote).map((o) => db.orgs.find((x) => x.id === o.rooferId)?.short ?? "");
  return { cards: cards.sort((a, b) => a.quote.price - b.quote.price), waiting };
}

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Mon 19 Oct" for a YYYY-MM-DD date — same text on the server and in every browser. */
export const shortDay = (d: string) => { const t = new Date(`${d}T12:00:00Z`); return `${WD[t.getUTCDay()]} ${t.getUTCDate()} ${MO[t.getUTCMonth()]}`; };
