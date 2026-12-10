// Records library (pure: no I/O). Every signed hand-over on the network, filed with each business involved:
// delivery notes and collection notes (supplier and roofer both keep a copy), goods received at the yard
// (supplier), and customer job sign-offs (roofer). Built from the orders, purchase orders and jobs themselves.
import type { Db, Signoff } from "./types";
import { docNo, RECORD_LABEL, type RecordKind } from "./signoff";

export type RecordRow = {
  kind: RecordKind;
  id: string; // order / PO / job id
  no: string; // document number, e.g. DN-HR-1053
  at: string;
  s: Signoff;
  title: string; // "HR-1053 · JOB-104"
  from: string; // who handed it over (company)
  to: string; // who received it (company or customer)
  where: string;
  orgs: string[]; // businesses that keep this record
};

const short = (db: Db, id: string) => db.orgs.find((o) => o.id === id)?.short ?? id;

export function allRecords(db: Db): RecordRow[] {
  const out: RecordRow[] = [];
  for (const o of db.orders) {
    if (!o.handover) continue;
    const kind: RecordKind = o.status === "collected" || o.fulfilment === "collect" ? "collection" : "delivery";
    out.push({ kind, id: o.id, no: docNo(kind, o.id), at: o.handover.at, s: o.handover, title: `${o.id} · ${o.jobRef}`, from: short(db, o.supplierId), to: short(db, o.rooferId), where: kind === "delivery" ? o.siteAddress : `Collected from ${short(db, o.supplierId)}`, orgs: [o.supplierId, o.rooferId] });
  }
  for (const p of db.purchaseOrders) {
    if (!p.handover) continue;
    out.push({ kind: "goods_in", id: p.id, no: docNo("goods_in", p.id), at: p.handover.at, s: p.handover, title: `${p.id} from ${p.vendor}`, from: p.vendor, to: short(db, p.supplierId), where: `${short(db, p.supplierId)} yard`, orgs: [p.supplierId] });
  }
  for (const j of db.jobs) {
    if (!j.signoff) continue;
    const c = db.customers.find((x) => x.id === j.customerId);
    out.push({ kind: "job", id: j.id, no: docNo("job", j.id), at: j.signoff.at, s: j.signoff, title: `${j.ref} · ${j.title}`, from: short(db, j.rooferId), to: c?.name ?? "Customer", where: j.address, orgs: [j.rooferId] });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** The records a business keeps (the system owner sees every business's). */
export const recordsFor = (db: Db, orgId: string | "all") => (orgId === "all" ? allRecords(db) : allRecords(db).filter((r) => r.orgs.includes(orgId)));

export const findRecord = (db: Db, orgId: string | "all", kind: string, id: string) => recordsFor(db, orgId).find((r) => r.kind === kind && r.id === id);

export type RecordFilter = { q?: string; kind?: string; show?: string; org?: string };

/** Search by document no., order / job, company, customer, or who signed; narrow by type and problems / unsigned. */
export function filterRecords(rows: RecordRow[], f: RecordFilter): RecordRow[] {
  const q = (f.q ?? "").trim().toLowerCase();
  return rows.filter((r) =>
    (!f.kind || f.kind === "all" || r.kind === f.kind) &&
    (!f.org || r.orgs.includes(f.org)) &&
    (f.show !== "problems" || !r.s.allGood) &&
    (f.show !== "unsigned" || !!r.s.unsigned) &&
    (!q || [r.no, r.title, r.from, r.to, r.where, r.s.name, r.s.role ?? "", r.s.from ?? "", RECORD_LABEL[r.kind]].some((t) => t.toLowerCase().includes(q))));
}

/** Counts for the top of the library. */
export function recordCounts(rows: RecordRow[]) {
  const by = { delivery: 0, collection: 0, goods_in: 0, job: 0 } as Record<RecordKind, number>;
  for (const r of rows) by[r.kind]++;
  return { total: rows.length, by, problems: rows.filter((r) => !r.s.allGood).length, unsigned: rows.filter((r) => r.s.unsigned).length };
}

/**
 * Demo only: sample data was made before signatures existed, so give finished deliveries, collections, booked-in
 * lorries and finished jobs a sample signed record (the signature is drawn from the name). Never overwrites a real one.
 */
export function applyDemoSignoffs(db: Db) {
  for (const o of db.orders) {
    if (o.handover || (o.status !== "delivered" && o.status !== "collected")) continue;
    // Who'd have signed: someone from the job's crew on site, or whoever ordered it for a collection
    const job = o.jobId ? db.jobs.find((j) => j.id === o.jobId) : undefined;
    const crew = job?.crewIds.map((id) => db.workers.find((w) => w.id === id)?.name).find(Boolean);
    const collector = db.users.find((u) => u.id === o.placedBy && u.orgId === o.rooferId)?.name;
    const name = o.status === "collected" ? collector ?? crew : crew ?? o.podName;
    if (!name) continue;
    o.handover = { name, role: `${o.status === "collected" ? "Collecting for" : o.podName === "Site foreman" ? "Site foreman," : "Site,"} ${short(db, o.rooferId)}`, at: o.podAt ?? o.updatedAt, by: o.driverId ?? o.pickerId ?? o.placedBy, allGood: !o.issue, note: o.issue?.text, sig: "demo" };
  }
  for (const p of db.purchaseOrders) {
    if (p.handover || p.status !== "received" || !p.receivedAt) continue;
    const yard = db.users.find((u) => u.orgId === p.supplierId && u.role === "yard") ?? db.users.find((u) => u.orgId === p.supplierId);
    const short_ = p.lines.some((l) => (l.received ?? l.qty) < l.qty);
    p.handover = { name: yard?.name ?? "Yard", role: `Yard, ${short(db, p.supplierId)}`, from: p.haulier ? `Driver, ${p.haulier}` : `Driver, ${p.vendor}`, at: p.receivedAt, by: yard?.id ?? p.by, allGood: !short_, note: short_ ? "Arrived short — see the counts" : undefined, sig: "demo" };
  }
  for (const j of db.jobs) {
    if (j.signoff || j.status !== "complete" || !j.completedAt || j.callout) continue;
    const c = db.customers.find((x) => x.id === j.customerId);
    if (!c) continue;
    const crew = db.users.find((u) => u.orgId === j.rooferId && u.role === "crew") ?? db.users.find((u) => u.orgId === j.rooferId);
    j.signoff = { name: c.name, role: "Homeowner", at: j.completedAt, by: crew?.id ?? "", allGood: true, sig: "demo" };
  }
}
