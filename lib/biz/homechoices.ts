// Homeowner material choices (pick the slate, ridge, underlay… for their own roof) and their job history
// across every roofer — with where each material came from (supplier + where it's made).
import type { Db, JobType, ServiceRequest } from "../types";
import { stockRows } from "../engine";
import { milesBetween } from "../geo";
import { manufacturerOf } from "./manufacturers";
import { materialsPlan, suggestedPlan } from "./sitematerials";

export type ChoiceGroup = { id: string; label: string; help: string; categories: string[]; skus?: string[]; jobs: JobType[] };

/** What a homeowner can choose for each kind of job. Options are every product in these categories sold on the network. */
export const CHOICE_GROUPS: ChoiceGroup[] = [
  { id: "covering", label: "Roof covering", help: "The slates or tiles you'll see on your roof for the next 60–100 years.", categories: ["Slates & tiles"], jobs: ["reslate", "retile", "repair", "insurance"] },
  { id: "ridge", label: "Ridge", help: "The capping along the top of the roof — traditional mortar-bedded or modern dry-fix.", categories: ["Ridge & verge"], skus: ["RD-HR-GY", "RD-DRY-6M"], jobs: ["reslate", "retile"] },
  { id: "underlay", label: "Underlay", help: "The waterproof layer under the slates. Breathable membranes stop condensation in the loft.", categories: ["Membranes & felt"], skus: ["MB-PERMO", "MB-1F"], jobs: ["reslate", "retile", "insurance"] },
  { id: "flat", label: "Flat roof finish", help: "The top coat of a GRP (fibreglass) flat roof.", categories: ["Flat roofing (GRP)"], skus: ["GR-TOPCT", "MB-SBS"], jobs: ["flat"] },
];

/**
 * How much of each product covers the same job, so swapping one for another keeps the roof covered, not the count:
 * slates/tiles per m² of roof (typical laps), ridge in metres per unit. Approximate — the roofer checks before approving.
 */
const PER_M2: Record<string, number> = { "SL-SP-5025": 20, "SL-WE-5025": 20, "SL-SP-4025": 26, "SL-RECL": 22, "TL-MOD-SG": 10, "TL-R49-GR": 15 };
const METRES: Record<string, number> = { "RD-HR-GY": 0.45, "RD-DRY-6M": 6 };
function convert(from: string, to: string, qty: number) {
  if (PER_M2[from] && PER_M2[to]) return Math.ceil((qty / PER_M2[from]) * PER_M2[to] / 10) * 10;
  if (METRES[from] && METRES[to]) return Math.max(1, Math.ceil((qty * METRES[from]) / METRES[to]));
  return qty;
}

export const groupsForJob = (t: JobType) => CHOICE_GROUPS.filter((g) => g.jobs.includes(t));

export type ChoiceOption = {
  sku: string; name: string; unit: string; fromPrice: number; priceBand: 1 | 2 | 3; origin: string; maker: string;
  inStockAt: number; nearest?: { name: string; town: string; miles: number | null; left: number }; usual: boolean;
};

/** Every option for a group, cheapest first, with stock across suppliers and the nearest one that has it. */
/** Every supplier's stock rows by sku — work this out once per page and share it between groups. */
export function supplierRows(db: Db, now: number) {
  return new Map(db.orgs.filter((o) => o.kind === "supplier").map((s) => [s.id, new Map(stockRows(db, s.id, now).map((r) => [r.product.sku, r]))]));
}

export function optionsFor(db: Db, group: ChoiceGroup, town: string, jobType: JobType, now: number, shared?: ReturnType<typeof supplierRows>): ChoiceOption[] {
  const usual = new Set(suggestedPlan({ type: jobType, quoteValue: 0 }).map((l) => l.sku));
  const suppliers = db.orgs.filter((o) => o.kind === "supplier");
  const rows = shared ?? supplierRows(db, now);
  const skus = [...new Set(db.products.filter((p) => p.active && group.categories.includes(p.category) && (!group.skus || group.skus.includes(p.sku))).map((p) => p.sku))];
  return skus.map((sku) => {
    const offers = suppliers.map((s) => ({ s, r: rows.get(s.id)!.get(sku) })).filter((x) => x.r);
    const p = offers[0]!.r!.product;
    const m = manufacturerOf(p.vendor);
    const inStock = offers.filter((x) => x.r!.available > 0).map((x) => ({ name: x.s.short, town: x.s.town, miles: milesBetween(town, x.s.town), left: x.r!.available }))
      .sort((a, b) => (a.miles ?? 99) - (b.miles ?? 99));
    return {
      sku, name: p.name, unit: p.unit, fromPrice: Math.min(...offers.map((x) => x.r!.product.price)), priceBand: 1 as 1 | 2 | 3,
      origin: m?.depot ?? "Made in the UK", maker: m?.name ?? p.vendor,
      inStockAt: inStock.length, nearest: inStock[0], usual: usual.has(sku),
    };
  }).map((o, _i, all) => {
    // Price shown to homeowners as £ / ££ / £££ within the group (roofers' trade prices stay private)
    const lo = Math.min(...all.map((x) => x.fromPrice)), hi = Math.max(...all.map((x) => x.fromPrice));
    const f = hi > lo ? (o.fromPrice - lo) / (hi - lo) : 0;
    return { ...o, priceBand: (f < 0.34 ? 1 : f < 0.67 ? 2 : 3) as 1 | 2 | 3 };
  }).sort((a, b) => Number(b.usual) - Number(a.usual) || a.fromPrice - b.fromPrice);
}

/**
 * The job's materials list with the homeowner's choices swapped in: in each chosen group, the planned item(s) from that
 * group are replaced by the chosen product (same total amount — the roofer checks the quantity when approving).
 */
export function planWithChoices(db: Db, plan: { sku: string; qty: number }[], choices: { group: string; sku: string }[]) {
  const catOf = (sku: string) => db.products.find((p) => p.sku === sku)?.category ?? "";
  let out = plan.map((l) => ({ ...l }));
  const changes: { group: string; from?: string; to: string; qty: number }[] = [];
  for (const c of choices) {
    const g = CHOICE_GROUPS.find((x) => x.id === c.group);
    if (!g) continue;
    const inGroup = (sku: string) => g.categories.includes(catOf(sku)) && (!g.skus || g.skus.includes(sku));
    const hits = out.filter((l) => inGroup(l.sku));
    if (hits.some((l) => l.sku === c.sku)) continue; // already what they chose
    const main = [...hits].sort((a, b) => b.qty - a.qty)[0];
    const qty = main ? convert(main.sku, c.sku, main.qty) : 1;
    out = out.filter((l) => l !== main);
    const same = out.find((l) => l.sku === c.sku);
    if (same) same.qty += qty; else out.push({ sku: c.sku, qty });
    changes.push({ group: g.label, from: main?.sku, to: c.sku, qty });
  }
  return { plan: out, changes };
}

export type HomeJob = {
  jobId: string; roofer: string; color: string; phone: string; ref: string; title: string; status: string; startDate?: string; completedAt?: string;
  guaranteeYears?: number; reportToken?: string; requestToken?: string;
  materials: { name: string; qty: number; unit: string; supplier: string; supplierTown: string; maker: string; origin: string; status: string; at?: string }[];
};

/** Every job any roofer has done (or is doing) for this homeowner, newest first, with where each material came from. */
export function homeJobs(db: Db, homeownerId: string): HomeJob[] {
  const custs = db.customers.filter((c) => c.homeownerId === homeownerId);
  const ids = new Set(custs.map((c) => c.id));
  return db.jobs.filter((j) => ids.has(j.customerId) && j.status !== "cancelled")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((j) => {
      const r = db.orgs.find((o) => o.id === j.rooferId);
      const req: ServiceRequest | undefined = j.requestId ? db.serviceRequests.find((x) => x.id === j.requestId) : undefined;
      const materials = db.orders.filter((o) => o.jobId === j.id && o.status !== "cancelled").flatMap((o) => {
        const s = db.orgs.find((x) => x.id === o.supplierId);
        const delivered = o.status === "delivered" || o.status === "collected";
        const row = (sku: string, qty: number) => {
          const p = db.products.find((x) => x.sku === sku && x.supplierId === o.supplierId);
          const m = p ? manufacturerOf(p.vendor) : undefined;
          return { name: p?.name ?? sku, qty, unit: p?.unit ?? "", supplier: s?.short ?? "", supplierTown: s?.town ?? "", maker: m?.name ?? p?.vendor ?? "", origin: m?.depot ?? "", status: o.status, at: delivered ? o.podAt ?? o.updatedAt : undefined };
        };
        return o.lines.flatMap((l) => [
          ...((l.picked ?? l.qty) > 0 ? [row(l.sku, l.picked ?? l.qty)] : []),
          ...(l.sub?.status === "approved" && l.sub.qty > 0 ? [row(l.sub.sku, l.sub.qty)] : []),
        ]);
      });
      return {
        jobId: j.id, roofer: r?.name.replace(" (demo)", "") ?? "", color: r?.color ?? "#64748b", phone: r?.phone ?? "", ref: j.ref, title: j.title, status: j.status,
        startDate: j.startDate, completedAt: j.completedAt, guaranteeYears: j.guarantee?.years, reportToken: j.status === "complete" ? j.reportToken : undefined, requestToken: req?.token, materials,
      };
    });
}

/** The roofer's view of a job's homeowner choices (null if none). */
export function choicesForJob(db: Db, jobId: string) {
  const job = db.jobs.find((j) => j.id === jobId);
  const req = job?.requestId ? db.serviceRequests.find((r) => r.id === job.requestId) : undefined;
  if (!job || !req?.materialChoices?.length) return null;
  const name = (sku: string) => db.products.find((p) => p.sku === sku)?.name ?? sku;
  const { plan, changes } = planWithChoices(db, materialsPlan(job), req.materialChoices);
  return {
    at: req.choicesAt, plan,
    picks: req.materialChoices.map((c) => ({ group: CHOICE_GROUPS.find((g) => g.id === c.group)?.label ?? c.group, sku: c.sku, name: name(c.sku) })),
    changes: changes.map((c) => ({ ...c, fromName: c.from ? name(c.from) : undefined, toName: name(c.to) })),
  };
}
