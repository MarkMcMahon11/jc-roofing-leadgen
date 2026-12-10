// Site materials: what each job needs, what's been delivered or is on the way, what the site is short of,
// and a ready-made delivery order (best supplier with stock, trusted first) the owner only has to approve.
import type { Db, Job, JobType, Org } from "../types";
import { roundUpTo } from "../engine";
import { offersFor, rankOffers, type Offer } from "../views";

/** Typical materials per job type for a job of `typical` £ value; scaled by the job's quote. [sku, qty] */
const RECIPES: Record<JobType, { typical: number; items: [string, number][] }> = {
  reslate: { typical: 8000, items: [["SL-SP-5025", 1400], ["BT-2550-48", 70], ["NL-CU-38", 8], ["MB-PERMO", 3], ["RD-HR-GY", 14], ["LD-C4-150", 2], ["CM-25", 4]] },
  retile: { typical: 6500, items: [["TL-MOD-SG", 900], ["BT-2538-48", 60], ["MB-PERMO", 2], ["RD-DRY-6M", 2], ["VG-DRY-UNI", 16], ["NL-ANNULAR", 4]] },
  repair: { typical: 1500, items: [["SL-SP-5025", 80], ["NL-CU-38", 1], ["LD-SEAL", 2], ["BT-2550-48", 6]] },
  flat: { typical: 4000, items: [["GR-RESIN", 3], ["GR-TOPCT", 2], ["GR-MAT450", 1], ["GR-TRIM", 10], ["OSB3-18", 12]] },
  gutters: { typical: 2500, items: [["GT-HR-112", 12], ["GT-UNION", 12], ["DP-68-25", 4], ["FS-UPVC-225", 6], ["SF-UPVC-300", 6]] },
  chimney: { typical: 3500, items: [["LD-C4-300", 2], ["LD-C5-450", 1], ["LD-SEAL", 3], ["CM-25", 8], ["SD-BULK", 1]] },
  leadwork: { typical: 1800, items: [["LD-C4-150", 3], ["LD-C4-300", 2], ["LD-SEAL", 4]] },
  insurance: { typical: 4000, items: [["SL-SP-5025", 400], ["BT-2550-48", 30], ["NL-CU-38", 3], ["MB-PERMO", 1], ["RD-HR-GY", 6]] },
  solar: { typical: 6000, items: [["LD-C4-150", 1], ["LD-SEAL", 2]] }, // panels come from the solar wholesaler; flashings and sealant from the yard
  other: { typical: 1500, items: [["NL-CU-38", 1], ["LD-SEAL", 1]] },
};

/** The job's materials list: the one saved on the job, otherwise worked out from its type and size. */
export function materialsPlan(job: Job): { sku: string; qty: number }[] {
  if (job.materials?.length) return job.materials;
  return suggestedPlan(job);
}

/** The usual list for this type and size of job — what "Use the suggested list" puts back. */
export function suggestedPlan(job: Pick<Job, "type" | "quoteValue">): { sku: string; qty: number }[] {
  const r = RECIPES[job.type];
  if (!r) return [];
  const f = Math.min(2.5, Math.max(0.4, (job.quoteValue || r.typical) / r.typical));
  const x = (q: number) => Math.round(q * f * 1e6) / 1e6; // 1400×1.1 must be 1540, not 1540.0000000000002 → 1550
  return r.items.map(([sku, q]) => ({ sku, qty: q >= 100 ? roundUpTo(x(q), 10) : Math.max(1, Math.ceil(x(q))) }));
}

const COMING = ["submitted", "accepted", "picking", "ready", "dispatched"];
const DONE = ["delivered", "collected"];

export type SiteLine = { sku: string; name: string; unit: string; needed: number; delivered: number; coming: number; short: number };
export type DraftOrder = { supplierId: string; supplier: string; color: string; trusted: boolean; miles: number | null; lines: { sku: string; name: string; unit: string; qty: number; price: number; inStock: boolean }[]; total: number };
export type SiteStatus = {
  jobId: string; ref: string; title: string; address: string; status: Job["status"]; startDate?: string;
  lines: SiteLine[]; shortLines: SiteLine[]; urgent: boolean; neededBy: string; drafts: DraftOrder[];
};

const DAY = 86_400_000;
const LONDON = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
const ymd = (t: number) => LONDON.format(t); // the date in the UK, not UTC (00:00–01:00 BST is still "today")
const dayBefore = (d: string) => new Date(Date.parse(`${d}T12:00:00Z`) - DAY).toISOString().slice(0, 10);

/**
 * Units one order line brings to site, credited to the item it was ordered as: the picked amount (or, before picking,
 * the ordered amount less any approved substitute) plus the approved substitute that tops it up.
 */
export function lineUnits(l: { qty: number; picked?: number; sub?: { status: string; qty: number } }) {
  const subQty = l.sub?.status === "approved" ? l.sub.qty : 0;
  return (l.picked ?? Math.max(0, l.qty - subQty)) + subQty;
}

/** Needed vs delivered vs on the way for one job. Approved substitutes count towards the item they replace. */
export function siteLines(db: Db, job: Job, byJob?: Map<string, Db["orders"]>): SiteLine[] {
  const plan = materialsPlan(job);
  const orders = (byJob ? byJob.get(job.id) ?? [] : db.orders.filter((o) => o.jobId === job.id)).filter((o) => o.rooferId === job.rooferId);
  const name = (sku: string) => db.products.find((p) => p.sku === sku);
  return plan.map((p) => {
    let delivered = 0, coming = 0;
    for (const o of orders) for (const l of o.lines) {
      // Credit the line to the item it was ordered as; a substitute only counts for its own item when the original isn't on the plan
      const got = l.sku === p.sku ? lineUnits(l) : l.sub?.status === "approved" && l.sub.sku === p.sku && !plan.some((x) => x.sku === l.sku) ? l.sub.qty : 0;
      if (!got) continue;
      if (DONE.includes(o.status)) delivered += got; else if (COMING.includes(o.status)) coming += got;
    }
    // Orders waiting for the owner's OK count as on the way, so the site isn't flagged (and approved) again
    for (const h of db.heldOrders ?? []) if (h.status === "waiting" && h.order.jobId === job.id) for (const l of h.order.lines) if (l.sku === p.sku) coming += l.qty;
    const prod = name(p.sku);
    return { sku: p.sku, name: prod?.name ?? p.sku, unit: prod?.unit ?? "", needed: p.qty, delivered, coming, short: Math.max(0, p.qty - delivered - coming) };
  });
}

/** Group the shortfall into ready-to-send orders: each item from the best supplier with enough stock (trusted first, then nearest). */
export function draftOrders(short: SiteLine[], offers: Map<string, Offer[]>, roofer: Org): DraftOrder[] {
  const bySupplier = new Map<string, DraftOrder>();
  // Prefer one supplier for everything: score each supplier by how many short items it can fully supply
  const score = new Map<string, number>();
  for (const l of short) for (const o of offers.get(l.sku) ?? []) if (o.left >= l.short) score.set(o.supplierId, (score.get(o.supplierId) ?? 0) + 1 + (o.trusted ? 0.5 : 0));
  for (const l of short) {
    const list = offers.get(l.sku) ?? [];
    if (!list.length) continue;
    const ranked = rankOffers(list, l.short).sort((a, b) => {
      const ea = a.left >= l.short ? 0 : 1, eb = b.left >= l.short ? 0 : 1;
      return ea - eb || Number(b.trusted) - Number(a.trusted) || (score.get(b.supplierId) ?? 0) - (score.get(a.supplierId) ?? 0);
    });
    // One supplier if anyone has enough; otherwise buy what's in stock from each supplier in turn (nearest/trusted first)
    const plan: { o: Offer; qty: number; inStock: boolean }[] = [];
    if (ranked[0].left >= l.short || !ranked.some((o) => o.left > 0)) plan.push({ o: ranked[0], qty: l.short, inStock: ranked[0].left >= l.short });
    else {
      let need = l.short;
      for (const o of [...ranked].filter((x) => x.left > 0).sort((a, b) => Number(b.trusted) - Number(a.trusted) || (a.miles ?? 999) - (b.miles ?? 999))) {
        if (need <= 0) break;
        const take = Math.min(need, o.left);
        plan.push({ o, qty: take, inStock: true });
        need -= take;
      }
      if (need > 0) { // the rest waits on whichever supplier has stock arriving soonest
        const next = [...ranked].filter((x) => x.nextIn?.eta).sort((a, b) => (a.nextIn!.eta ?? "9").localeCompare(b.nextIn!.eta ?? "9"))[0] ?? ranked[0];
        plan.push({ o: next, qty: need, inStock: false });
      }
    }
    for (const { o, qty, inStock } of plan) {
      const d = bySupplier.get(o.supplierId) ?? { supplierId: o.supplierId, supplier: o.short, color: o.color, trusted: o.trusted, miles: o.miles, lines: [], total: 0 };
      const same = d.lines.find((x) => x.sku === l.sku);
      if (same) { same.qty += qty; same.inStock = same.inStock && inStock; } else d.lines.push({ sku: l.sku, name: l.name, unit: o.unit || l.unit, qty, price: o.price, inStock });
      d.total = Math.round((d.total + o.price * qty) * 100) / 100;
      bySupplier.set(o.supplierId, d);
    }
  }
  void roofer;
  return [...bySupplier.values()].sort((a, b) => b.lines.length - a.lines.length);
}

/** Jobs that will run out: on site now, or starting within the next 7 days, and short of something. */
export function sitesRunningLow(db: Db, roofer: Org, now: number, opts: { drafts?: boolean; offers?: Map<string, Offer[]> } = {}): SiteStatus[] {
  const today = ymd(now), week = ymd(now + 7 * DAY), tomorrow = ymd(now + DAY);
  const jobs = db.jobs.filter((j) => j.rooferId === roofer.id && (j.status === "in_progress" || (j.status === "booked" && j.startDate && j.startDate <= week)));
  const out: SiteStatus[] = [];
  let off = opts.offers;
  const byJob = new Map<string, Db["orders"]>(); // index orders by job once instead of scanning them all for every job
  for (const o of db.orders) if (o.jobId && o.rooferId === roofer.id) byJob.set(o.jobId, [...(byJob.get(o.jobId) ?? []), o]);
  const withDrafts = opts.drafts !== false;
  for (const j of jobs) {
    const lines = siteLines(db, j, byJob);
    const shortLines = lines.filter((l) => l.short > 0);
    if (!shortLines.length) continue;
    if (withDrafts) off ??= offersFor(db, roofer, now);
    const urgent = j.status === "in_progress" || (j.startDate ?? "9") <= ymd(now + 2 * DAY);
    // On site already → tomorrow; booked → the day before it starts (never earlier than tomorrow)
    const before = j.startDate ? dayBefore(j.startDate) : tomorrow;
    const neededBy = j.status === "in_progress" || before < tomorrow ? tomorrow : before;
    out.push({ jobId: j.id, ref: j.ref, title: j.title, address: j.address, status: j.status, startDate: j.startDate, lines, shortLines, urgent, neededBy, drafts: withDrafts && off ? draftOrders(shortLines, off, roofer) : [] });
  }
  void today;
  return out.sort((a, b) => Number(b.urgent) - Number(a.urgent) || (a.startDate ?? "").localeCompare(b.startDate ?? ""));
}

/** One site's status (or null if it isn't short of anything). */
export function siteStatus(db: Db, roofer: Org, jobId: string, now: number): SiteStatus | null {
  const j = db.jobs.find((x) => x.id === jobId && x.rooferId === roofer.id);
  if (!j || !(j.status === "in_progress" || (j.status === "booked" && j.startDate && j.startDate <= ymd(now + 7 * DAY)))) return null;
  const lines = siteLines(db, j);
  const shortLines = lines.filter((l) => l.short > 0);
  if (!shortLines.length) return null;
  const tomorrow = ymd(now + DAY);
  const before = j.startDate ? dayBefore(j.startDate) : tomorrow;
  return {
    jobId: j.id, ref: j.ref, title: j.title, address: j.address, status: j.status, startDate: j.startDate, lines, shortLines,
    urgent: j.status === "in_progress" || (j.startDate ?? "9") <= ymd(now + 2 * DAY),
    neededBy: j.status === "in_progress" || before < tomorrow ? tomorrow : before,
    drafts: draftOrders(shortLines, offersFor(db, roofer, now), roofer),
  };
}

/** "Needs attention" lines for sites running low — each links straight to the filled-in order. */
export function siteAlerts(db: Db, roofer: Org, now: number) {
  return sitesRunningLow(db, roofer, now, { drafts: false }).map((s) => {
    const items = s.shortLines.slice(0, 3).map((l) => `${l.short.toLocaleString("en-GB")} ${l.name}`).join(", ") + (s.shortLines.length > 3 ? ` +${s.shortLines.length - 3} more` : "");
    const crewIds = db.jobs.find((j) => j.id === s.jobId)?.crewIds ?? [];
    return {
      jobId: s.jobId, crewIds, skus: s.shortLines.map((l) => l.sku).join(","),
      text: `⚠ ${s.ref} ${s.title} ${s.status === "in_progress" ? "is running low" : "will be short"}: ${items} — the order is ready, approve delivery`,
      href: `/r/jobs/${s.jobId}/restock`, level: (s.urgent ? "warning" : "action") as "warning" | "action",
    };
  });
}

export type CustomerSite = { rooferId: string; roofer: string; color: string; trusted: boolean; jobId: string; ref: string; title: string; town: string; urgent: boolean; onSite: boolean; startDate?: string; neededBy: string; items: { sku: string; name: string; unit: string; short: number; inYard: number }[] };

/**
 * For a supplier: its customers' sites that are running low on things this yard sells — orders that are about to come in
 * once the roofer approves. Only roofers who list this supplier as trusted or as their usual supplier are shown.
 */
export function customerSitesLow(db: Db, supplierId: string, now: number, available: Map<string, number>): CustomerSite[] {
  const sells = new Set(db.products.filter((p) => p.supplierId === supplierId && p.active).map((p) => p.sku));
  const out: CustomerSite[] = [];
  for (const r of db.orgs.filter((o) => o.kind === "roofer")) {
    const trusted = !!r.trusted?.includes(supplierId);
    if (!trusted && r.preferred !== supplierId) continue;
    for (const s of sitesRunningLow(db, r, now, { drafts: false })) {
      const items = s.shortLines.filter((l) => sells.has(l.sku)).map((l) => ({ sku: l.sku, name: l.name, unit: l.unit, short: l.short, inYard: Math.max(0, available.get(l.sku) ?? 0) }));
      if (!items.length) continue;
      const job = db.jobs.find((j) => j.id === s.jobId);
      out.push({ rooferId: r.id, roofer: r.short, color: r.color, trusted, jobId: s.jobId, ref: s.ref, title: s.title, town: job?.town ?? "", urgent: s.urgent, onSite: s.status === "in_progress", startDate: s.startDate, neededBy: s.neededBy, items });
    }
  }
  return out.sort((a, b) => Number(b.urgent) - Number(a.urgent) || Number(b.trusted) - Number(a.trusted) || a.neededBy.localeCompare(b.neededBy));
}


/** For people who don't see money (crew): the same status with every price and total removed before it leaves the server. */
export function withoutPrices(s: SiteStatus): SiteStatus {
  return { ...s, drafts: s.drafts.map((d) => ({ ...d, total: 0, lines: d.lines.map((l) => ({ ...l, price: 0 })) })) };
}

/** Every item sold on the network, once each — for picking items into a job's materials list. */
export function networkCatalog(db: Db) {
  const seen = new Map<string, { sku: string; name: string; unit: string; category: string }>();
  for (const p of db.products) if (p.active && !seen.has(p.sku)) seen.set(p.sku, { sku: p.sku, name: p.name, unit: p.unit, category: p.category });
  return [...seen.values()].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}
