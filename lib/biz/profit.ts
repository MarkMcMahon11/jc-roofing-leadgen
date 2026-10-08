// Job profit: quote vs what the job actually cost (materials ordered, labour from timesheets, plant hire).
// Pure: no I/O, so it is tested directly against the seed.
import type { Db, Job, Order } from "../types";
import { effectiveLines } from "../engine";
import { materialsCost } from "./common";
import { missingClockOut, shiftHours } from "./clock";
import { ymd } from "../format";

const DAY = 86_400_000;
export const LOW_MARGIN = 15; // % — below this the margin shows red

export type ProfitFlag = "loss" | "low_margin" | "labour_over" | "missing_clock_out" | "no_quote";
export type JobProfitSummary = {
  quote: number;
  materials: number;
  labour: number;
  labourHours: number;
  labourDays: number; // hours / 8 from timesheets
  labourDaysQuoted: number;
  hire: number;
  costs: number;
  profit: number;
  marginPct: number;
  flags: ProfitFlag[];
};

export const FLAG_TEXT: Record<ProfitFlag, string> = {
  loss: "Losing money",
  low_margin: `Margin under ${LOW_MARGIN}%`,
  labour_over: "Labour over the quoted days",
  missing_clock_out: "A shift has no clock-out",
  no_quote: "No quote value",
};

/** Whole days a hire item is (or was) on hire: on-hire day through off-hire day (or today), at least 1. */
export function hireDays(onHire: string, offHire: string | undefined, now: number): number {
  const a = Date.parse(`${onHire.slice(0, 10)}T12:00:00Z`);
  const b = Date.parse(`${(offHire ?? ymd(now)).slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  // Off-hired: the off-hire day isn't charged. Still on hire: today counts, you're paying for it.
  return Math.max(1, Math.round((b - a) / DAY) + (offHire ? 0 : 1));
}

export function hireCost(db: Db, job: Job, now: number): number {
  return db.hires.filter((h) => h.jobId === job.id && h.rooferId === job.rooferId).reduce((s, h) => s + hireDays(h.onHire, h.offHire, now) * h.dailyRate, 0);
}

/** Labour per worker on a job from timesheets (hours, £). */
export function labourByWorker(db: Db, job: Job, now: number) {
  const m = new Map<string, { workerId: string; hours: number; cost: number }>();
  for (const t of db.timesheets) {
    if (t.jobId !== job.id || t.rooferId !== job.rooferId) continue;
    const w = db.workers.find((x) => x.id === t.workerId);
    const h = shiftHours(t, now);
    const r = m.get(t.workerId) ?? { workerId: t.workerId, hours: 0, cost: 0 };
    r.hours += h;
    r.cost += w ? (h / 8) * w.dayRate : 0;
    m.set(t.workerId, r);
  }
  return [...m.values()];
}

export function jobProfit(db: Db, job: Job, now: number): JobProfitSummary {
  const materials = materialsCost(db, job);
  const workers = labourByWorker(db, job, now);
  const labourHours = workers.reduce((s, w) => s + w.hours, 0);
  // Legacy labour is the figure for jobs finished before timesheets were kept: once a job has timesheets they are
  // the record, otherwise the two would double count.
  const labour = workers.length ? workers.reduce((s, w) => s + w.cost, 0) : (job.legacyLabourCost ?? 0);
  const hire = hireCost(db, job, now);
  const costs = materials + labour + hire;
  const quote = job.quoteValue;
  const profit = quote - costs;
  const marginPct = quote > 0 ? (profit / quote) * 100 : 0;
  const labourDays = labourHours / 8;
  const flags: ProfitFlag[] = [];
  if (quote <= 0) flags.push("no_quote");
  else if (profit < 0) flags.push("loss");
  else if (marginPct < LOW_MARGIN) flags.push("low_margin");
  if (job.labourDaysQuoted > 0 && labourDays > job.labourDaysQuoted * crewSize(job)) flags.push("labour_over");
  if (db.timesheets.some((t) => t.jobId === job.id && missingClockOut(t, now))) flags.push("missing_clock_out");
  return { quote, materials, labour, labourHours, labourDays, labourDaysQuoted: job.labourDaysQuoted * crewSize(job), hire, costs, profit, marginPct, flags };
}

/** Quoted labour days are per job-day; with a crew of 3 a 2-day job budgets 6 worker-days. */
const crewSize = (job: Job) => Math.max(1, job.crewIds.length);

/** £ trade value of an order (what left the yard, or what was asked for). */
export function orderCost(db: Db, o: Order): number {
  if (o.status === "cancelled") return 0;
  return o.lines.flatMap(effectiveLines).reduce((t, e) => t + (db.products.find((x) => x.supplierId === o.supplierId && x.sku === e.sku)?.price ?? 0) * e.qty, 0);
}

/** Materials ordered for a job, merged per supplier + product. */
export function jobMaterials(db: Db, job: Job) {
  const m = new Map<string, { supplierId: string; sku: string; name: string; unit: string; qty: number; price: number; orderId: string }>();
  for (const o of db.orders) {
    if (o.jobId !== job.id || o.rooferId !== job.rooferId || o.status === "cancelled") continue;
    for (const e of o.lines.flatMap(effectiveLines)) {
      const p = db.products.find((x) => x.supplierId === o.supplierId && x.sku === e.sku);
      const k = `${o.supplierId}|${e.sku}`;
      const r = m.get(k) ?? { supplierId: o.supplierId, sku: e.sku, name: p?.name ?? e.sku, unit: p?.unit ?? "", qty: 0, price: p?.price ?? 0, orderId: o.id };
      r.qty += e.qty;
      r.orderId = o.id;
      m.set(k, r);
    }
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Things the owner should look at today, for the dashboard. */
export function profitAlerts(db: Db, rooferId: string, now: number): { text: string; href: string; level: "info" | "action" | "warning" }[] {
  const out: { text: string; href: string; level: "info" | "action" | "warning" }[] = [];
  const since = now - 60 * DAY;
  for (const job of db.jobs) {
    if (job.rooferId !== rooferId) continue;
    if (job.status === "in_progress") {
      const p = jobProfit(db, job, now);
      if (p.flags.includes("labour_over")) out.push({ text: `${job.ref} ${job.title}: ${p.labourDays.toFixed(1)} labour days used of ${p.labourDaysQuoted} quoted`, href: `/r/jobs/${job.id}`, level: "warning" });
      else if (p.flags.includes("loss") || p.flags.includes("low_margin")) out.push({ text: `${job.ref} ${job.title}: margin already down to ${Math.round(p.marginPct)}%`, href: `/r/jobs/${job.id}`, level: "warning" });
    } else if (job.status === "complete" && job.completedAt && Date.parse(job.completedAt) >= since) {
      const p = jobProfit(db, job, now);
      if (p.flags.includes("loss")) out.push({ text: `${job.ref} ${job.title} lost ${Math.round(-p.profit).toLocaleString("en-GB")} pounds`, href: `/r/jobs/${job.id}`, level: "warning" });
      else if (p.flags.includes("low_margin")) out.push({ text: `${job.ref} ${job.title} finished on a ${Math.round(p.marginPct)}% margin`, href: `/r/jobs/${job.id}`, level: "info" });
    }
  }
  const missing = db.timesheets.filter((t) => t.rooferId === rooferId && missingClockOut(t, now)).length;
  if (missing) out.push({ text: `${missing} shift${missing === 1 ? "" : "s"} with no clock-out — fix so labour costs are right`, href: "/r/timesheets", level: "action" });
  const rank = { warning: 0, action: 1, info: 2 } as const;
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
