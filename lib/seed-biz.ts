// Demo back office for every roofing company: crew, customers, jobs (built from the material orders they already
// placed), timesheets, invoices, plant hire and safety paperwork — with a few deliberate problems so every
// automation has something to show (overdue invoice, scaffold inspection due, expiring card, idle hire…).
import type { Customer, Db, Hire, Invoice, Job, JobType, Timesheet, Worker } from "./types";
import { effectiveLines } from "./engine";
import { jobPrefix } from "./format";

const FIRST = ["Andrew", "Fiona", "Graham", "Morag", "Iain", "Kirsty", "Stuart", "Elaine", "Craig", "Alison", "Duncan", "Shona", "Gordon", "Lorna", "Ross", "Heather", "Euan", "Catriona", "Fraser", "Isla", "Calum", "Mhairi", "Neil", "Ailsa"];
const LAST = ["Maxwell", "Johnstone", "Irving", "Bell", "Armstrong", "Graham", "Carruthers", "Kerr", "McMillan", "Thomson", "Wallace", "Murray", "Paterson", "Henderson", "Scott", "Rae", "Brown", "Little", "Haining", "McCall"];
const TRADES = ["Roofer", "Roofer", "Slater", "Labourer", "Leadworker"];
const TYPE_TITLE: Record<JobType, string> = { reslate: "Re-slate", retile: "Re-tile", repair: "Roof repair", flat: "Flat roof (GRP)", gutters: "Gutters & fascias", chimney: "Chimney rebuild", leadwork: "Leadwork", insurance: "Storm damage (insurance)", solar: "Solar panels", other: "Roof work" };
export const HAZARDS: Record<JobType, string[]> = {
  reslate: ["Working at height", "Fragile rooflights", "Falling materials", "Manual handling (slates)", "Weather / wind"],
  retile: ["Working at height", "Falling materials", "Manual handling (tiles)", "Weather / wind"],
  repair: ["Working at height", "Roof ladder use", "Falling materials"],
  flat: ["Working at height", "Hot works / chemicals (resin)", "Edge protection", "Fumes"],
  gutters: ["Working at height", "Ladder use", "Overhead cables"],
  chimney: ["Working at height", "Falling masonry", "Dust (silica)", "Manual handling"],
  leadwork: ["Working at height", "Lead exposure (hygiene)", "Hot works"],
  insurance: ["Working at height", "Storm-damaged structure", "Falling materials", "Weather / wind"],
  solar: ["Working at height", "Electrical (DC cabling)", "Manual handling (panels)", "Weather / wind"],
  other: ["Working at height", "Falling materials"],
};
export const RAMS_METHOD: Record<JobType, string> = {
  reslate: "Scaffold erected and inspected; strip slates to sarking, inspect and replace boards, membrane, re-slate with copper nails, ridge bedded; daily clean-up, debris via chute to skip.",
  retile: "Scaffold erected and inspected; strip tiles and battens, new membrane and battens, re-tile, dry ridge and verge; debris via chute to skip.",
  repair: "Access by scaffold tower or roof ladder; replace damaged slates/tiles with hooks; check flashings; photos before and after.",
  flat: "Edge protection fitted; strip old covering, new OSB3 deck, GRP laminate and topcoat in dry conditions only; resin stored safely.",
  gutters: "Scaffold tower or podium; remove old gutters/fascias, fit new uPVC, test falls with water.",
  chimney: "Scaffold with loading bay; take down to sound brickwork, rebuild, new lead flashings, pots and cowls.",
  leadwork: "Safe access; cut and dress lead to code, wash hands before eating, clean-up of offcuts for recycling.",
  insurance: "Make safe first; record all damage with photos for the insurer; repair like for like.",
  solar: "Scaffold erected and inspected; fix roof hooks under lifted slates/tiles, rails and panels; DC cabling by the MCS installer; slates/tiles refitted and checked.",
  other: "Safe access agreed on site before work starts; photos before and after.",
};
const typeFromKit = (skus: string[]): JobType =>
  skus.some((s) => s.startsWith("GR-")) ? "flat" : skus.some((s) => s.startsWith("GT-") || s.startsWith("FS-")) ? "gutters" :
  skus.some((s) => s === "SL-WE-5025") ? "repair" : skus.some((s) => s.startsWith("TL-")) ? "retile" :
  skus.some((s) => s.startsWith("LD-")) && !skus.some((s) => s.startsWith("SL-SP")) ? "leadwork" : "reslate";

const DAY = 86_400_000;
const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedBiz(db: Db, now: number) {
  const r = rng(424242);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  let n = 0;
  const id = (p: string) => `${p}_${(++n).toString(36)}`; // "_" keeps seeded ids apart from ids made at run time
  const price = (supplierId: string, sku: string) => db.products.find((p) => p.supplierId === supplierId && p.sku === sku)?.price ?? 0;
  let invNo = 1000;
  const customers: Customer[] = [], jobs: Job[] = [], workers: Worker[] = [], timesheets: Timesheet[] = [], invoices: Invoice[] = [], hires: Hire[] = [];

  for (const roofer of db.orgs.filter((o) => o.kind === "roofer")) {
    const big = roofer.id === "cairn";
    // ---- crew ----
    const crew: Worker[] = [];
    const size = big ? 6 : 3 + Math.floor(r() * 3);
    for (let i = 0; i < size; i++) {
      const sub = i >= size - (big ? 2 : 1);
      const w: Worker = {
        id: id("w"), rooferId: roofer.id, name: `${pick(FIRST)} ${pick(LAST)}`, phone: `07${700 + Math.floor(r() * 299)} ${String(100000 + Math.floor(r() * 899999))}`,
        kind: sub ? "subcontractor" : "employee", trade: i === 0 ? "Roofer (lead)" : pick(TRADES), dayRate: sub ? 180 + Math.floor(r() * 5) * 10 : 130 + Math.floor(r() * 6) * 10,
        cards: [{ type: "CSCS", number: `CS${Math.floor(1e6 + r() * 8e6)}`, expires: ymd(now + (60 + Math.floor(r() * 900)) * DAY) }],
        active: true,
      };
      if (r() < 0.5) w.cards.push({ type: "IPAF", number: `IP${Math.floor(1e5 + r() * 8e5)}`, expires: ymd(now + (90 + Math.floor(r() * 700)) * DAY) });
      if (sub) {
        w.cis = { status: r() < 0.3 ? "gross" : "net20", utr: String(Math.floor(1e9 + r() * 8e9)) };
        w.insuranceExpires = ymd(now + (20 + Math.floor(r() * 300)) * DAY);
      }
      crew.push(w);
    }
    // deliberate problems for the demo
    crew[1].cards[0].expires = ymd(now + 18 * DAY); // CSCS expiring soon
    if (big) crew[2].cards[0].expires = ymd(now - 5 * DAY); // expired card
    const subby = crew.find((w) => w.kind === "subcontractor");
    if (subby && big) subby.insuranceExpires = ymd(now + 9 * DAY);
    workers.push(...crew);
    // The demo "squad leader" login is the lead roofer's own account, so "My jobs" and assignment notices show.
    const lead = db.users.find((u) => u.orgId === roofer.id && u.role === "crew");
    if (lead) { lead.workerId = crew[0].id; lead.name = crew[0].name; }
    const busy = new Set<string>(); // workerId|date already on a job
    const gang = () => crew.filter(() => r() < 0.7).slice(0, 3).map((w) => w.id).concat(crew[0].id).filter((v, i, a) => a.indexOf(v) === i);

    // ---- jobs from the orders this roofer already placed (one job per job reference) ----
    const mine = db.orders.filter((o) => o.rooferId === roofer.id && o.status !== "cancelled").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const byRef = new Map<string, typeof mine>();
    for (const o of mine) byRef.set(o.jobRef, [...(byRef.get(o.jobRef) ?? []), o]);
    let refNo = 300;
    const mkCustomer = (town: string, address: string): Customer => {
      const c: Customer = { id: id("c"), rooferId: roofer.id, name: `${pick(FIRST)} ${pick(LAST)}`, phone: `07${700 + Math.floor(r() * 299)} ${String(100000 + Math.floor(r() * 899999))}`, email: "", address, town, createdAt: new Date(now - 90 * DAY).toISOString(), builtBefore2000: r() < 0.7 };
      c.email = `${c.name.split(" ").pop()!.toLowerCase()}${Math.floor(r() * 90 + 10)}@example.com`;
      customers.push(c);
      return c;
    };
    for (const [jobRef, orders] of byRef) {
      if (Date.parse(orders[0].createdAt) < now - 28 * DAY && !orders.some((o) => o.status !== "delivered" && o.status !== "collected")) continue; // keep the demo document small
      const open = orders.some((o) => !["delivered", "collected"].includes(o.status));
      const first = orders[0];
      const town = first.siteAddress.split(",").pop()?.trim() || roofer.town;
      const cust = mkCustomer(town === "Collect from yard" ? roofer.town : town, first.siteAddress === "Collect from yard" ? `${10 + Math.floor(r() * 80)} Main Street, ${roofer.town}` : first.siteAddress);
      const skus = orders.flatMap((o) => o.lines.map((l) => l.sku));
      const type = /storm|insurance/i.test(jobRef) ? "insurance" : typeFromKit(skus);
      const materials = orders.reduce((s, o) => s + o.lines.flatMap(effectiveLines).reduce((t, e) => t + price(o.supplierId, e.sku) * e.qty, 0), 0);
      const days = Math.max(1, Math.min(10, Math.round(materials / 450) + (type === "reslate" ? 2 : 0)));
      const crewIds = gang();
      const labour = days * crewIds.reduce((s, w) => s + (crew.find((x) => x.id === w)?.dayRate ?? 150), 0);
      const quote = Math.round((materials * 1.25 + labour * 1.35 + 150) / 10) * 10;
      const start = Date.parse(first.createdAt) + DAY;
      const ref = /^[A-Z]{2,4}-\d+/.test(jobRef) ? jobRef.split(" ")[0] : `${jobPrefix(roofer)}-${++refNo}`;
      const title = jobRef.includes(" ") ? jobRef.split(" ").slice(1).join(" ") : TYPE_TITLE[type];
      const status: Job["status"] = open || start + days * DAY > now - DAY ? (start <= now ? "in_progress" : "booked") : "complete";
      const job: Job = {
        id: id("j"), rooferId: roofer.id, customerId: cust.id, ref, title, type, status, address: cust.address, town: cust.town,
        quoteValue: quote, labourDaysQuoted: days, startDate: ymd(start), days, crewIds, createdAt: new Date(start - 10 * DAY).toISOString(),
        completedAt: status === "complete" ? new Date(start + days * DAY).toISOString() : undefined,
        photos: [], notes: "",
        asbestos: cust.builtBefore2000 ? "survey_clear" : "not_needed",
        reportToken: status === "complete" ? Math.floor(r() * 1e16).toString(36) + Math.floor(r() * 1e16).toString(36) : undefined,
        guarantee: status === "complete" ? { issuedAt: new Date(Math.min(now - DAY, start + days * DAY)).toISOString(), years: type === "repair" ? 2 : 10, manufacturerRegistered: r() < 0.6 } : undefined,
        rams: { signed: status === "complete" || r() < 0.5 ? crewIds.map((w) => ({ workerId: w, at: new Date(start).toISOString() })) : [] },
        skip: ["reslate", "retile", "flat", "chimney"].includes(type) ? { company: "Solway Skips (demo)", size: "8 yard", deliveredAt: ymd(start), collectedAt: status === "complete" ? ymd(start + days * DAY) : undefined, wtnRef: status === "complete" && r() < 0.8 ? `WTN-${Math.floor(1e5 + r() * 9e5)}` : undefined, permitNeeded: r() < 0.25 } : undefined,
        scaffold: ["reslate", "retile", "chimney"].includes(type) ? { company: "Galloway Scaffolding (demo)", erectedAt: ymd(status === "complete" ? start - DAY : Math.min(start - DAY, now - 12 * DAY)), lastInspection: ymd(status === "complete" ? start + 5 * DAY : now - (r() < 0.5 ? 9 : 3) * DAY), struckAt: status === "complete" ? ymd(start + days * DAY + DAY) : undefined } : undefined,
      };
      if (status === "complete") job.legacyLabourCost = Math.round(labour * (0.85 + r() * 0.35)); // finished before timesheets
      jobs.push(job);
      for (const o of orders) o.jobId = job.id;

      // ---- invoices ----
      const completed = job.completedAt ? Date.parse(job.completedAt) : 0;
      const vat: Invoice["vat"] = r() < 0.15 ? "reverse_charge" : "standard";
      if (status === "complete") {
        const issued = Math.min(completed + DAY, now - 2 * 3_600_000);
        const due = issued + 14 * DAY;
        const paid = r() < 0.9 || due > now ? (due > now && r() < 0.5 ? undefined : (issued + 3 * DAY > now ? undefined : new Date(Math.min(now - 3_600_000, issued + (3 + r() * 12) * DAY)).toISOString())) : undefined;
        const inv: Invoice = { id: id("i"), rooferId: roofer.id, jobId: job.id, customerId: cust.id, number: `INV-${++invNo}`, kind: "final", lines: [{ desc: `${title} at ${cust.address}`, amount: quote }], vat, issuedAt: new Date(issued).toISOString(), dueAt: ymd(due), paidAt: paid, paidVia: paid ? pick(["Bank transfer", "Card (pay link)", "Cheque"]) : undefined, chases: [] };
        if (!paid) for (const d of [7, 14, 30] as const) if (due + d * DAY <= now) inv.chases.push({ at: new Date(due + d * DAY).toISOString(), stage: String(d) as "7", channel: "sms + email" });
        invoices.push(inv);
      } else {
        invoices.push({ id: id("i"), rooferId: roofer.id, jobId: job.id, customerId: cust.id, number: `INV-${++invNo}`, kind: "deposit", lines: [{ desc: `30% deposit — ${title}`, amount: Math.round(quote * 0.3) }], vat, issuedAt: job.createdAt, dueAt: ymd(Date.parse(job.createdAt) + 7 * DAY), paidAt: r() < 0.8 ? new Date(Date.parse(job.createdAt) + 3 * DAY).toISOString() : undefined, chases: [] });
      }

      // ---- timesheets (last 3 weeks only) ----
      for (let d = 0; d < days; d++) {
        const day = start + d * DAY;
        if (day > now || day < now - 21 * DAY || new Date(day).getUTCDay() === 0) continue;
        if (job.completedAt && day > Date.parse(job.completedAt)) continue;
        for (const w of crewIds) {
          const inAt = day - (day % DAY) + (6.5 + r()) * 3_600_000; // ~07:30–08:30 UK (BST)
          if (inAt > now || busy.has(`${w}|${ymd(day)}`)) continue; // a worker is only on one site a day
          busy.add(`${w}|${ymd(day)}`);
          const outAt = inAt + (8 + r() * 1.5) * 3_600_000;
          timesheets.push({ id: id("t"), rooferId: roofer.id, workerId: w, jobId: job.id, date: ymd(day), clockIn: new Date(inAt).toISOString(), clockOut: outAt < now ? new Date(outAt).toISOString() : undefined });
        }
      }
    }

    // ---- upcoming booked jobs (next 2 weeks) and quotes not yet accepted ----
    const extra = big ? 5 : 2 + Math.floor(r() * 2);
    for (let i = 0; i < extra; i++) {
      const type = pick(["reslate", "retile", "repair", "gutters", "chimney", "flat", "insurance"] as JobType[]);
      const cust = mkCustomer(roofer.town, `${1 + Math.floor(r() * 90)} ${pick(["High Street", "Church Road", "Station Road", "Victoria Road", "Mill Lane"])}, ${roofer.town}`);
      const booked = i < extra - 1;
      const start = now + (2 + Math.floor(r() * 12)) * DAY;
      const days = 1 + Math.floor(r() * 5);
      const job: Job = {
        id: id("j"), rooferId: roofer.id, customerId: cust.id, ref: `${jobPrefix(roofer)}-${++refNo}`, title: TYPE_TITLE[type], type, status: booked ? "booked" : "quoted",
        address: cust.address, town: cust.town, quoteValue: Math.round((800 + r() * 9000) / 10) * 10, labourDaysQuoted: days, startDate: booked ? ymd(start) : undefined, days,
        crewIds: booked ? gang() : [], createdAt: new Date(now - (2 + r() * 10) * DAY).toISOString(), photos: [], notes: "",
        asbestos: cust.builtBefore2000 ? (r() < 0.5 ? "survey_booked" : "survey_clear") : "not_needed",
        rams: booked ? { signed: [] } : undefined,
        insurance: type === "insurance" ? { insurer: pick(["Aviva", "Direct Line", "NFU Mutual", "Admiral"]), claimRef: `CLM-${Math.floor(1e6 + r() * 8e6)}`, damage: "Slates lifted and ridge displaced in storm" } : undefined,
      };
      jobs.push(job);
      if (booked) invoices.push({ id: id("i"), rooferId: roofer.id, jobId: job.id, customerId: cust.id, number: `INV-${++invNo}`, kind: "deposit", lines: [{ desc: `30% deposit — ${job.title}`, amount: Math.round(job.quoteValue * 0.3) }], vat: "standard", issuedAt: job.createdAt, dueAt: ymd(Date.parse(job.createdAt) + 7 * DAY), paidAt: r() < 0.6 ? new Date(Date.parse(job.createdAt) + 2 * DAY).toISOString() : undefined, chases: [] });
    }

    // ---- plant hire: one in use, one left on hire after its job finished (costing money) ----
    const live = jobs.filter((j) => j.rooferId === roofer.id && j.status === "in_progress")[0];
    const done = jobs.filter((j) => j.rooferId === roofer.id && j.status === "complete").at(-1);
    if (live) hires.push({ id: id("h"), rooferId: roofer.id, item: "Cherry picker 12 m", company: "Nithsdale Plant Hire (demo)", jobId: live.id, onHire: ymd(now - 2 * DAY), dailyRate: 145 });
    if (done && (big || r() < 0.5)) hires.push({ id: id("h"), rooferId: roofer.id, item: "Scaffold tower 6 m", company: "Nithsdale Plant Hire (demo)", jobId: done.id, onHire: ymd(Date.parse(done.startDate ?? ymd(now)) - DAY), dailyRate: 38 });
  }

  db.customers = customers;
  db.jobs = jobs;
  db.workers = workers;
  db.timesheets = timesheets;
  db.invoices = invoices;
  db.hires = hires;
  db.leftovers = [];
  db.messages = [];
  db.counters.invoice = invNo;
}
