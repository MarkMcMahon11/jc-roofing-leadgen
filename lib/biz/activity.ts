// A roofing company's activity log: what's happened across jobs, orders, crew, enquiries, vans and money, newest first.
// Built from what's already recorded (job history, order events, clock-ins, garage visits…), so it can never drift out of
// step with the real data. Money lines are for the owner only. Pure, so it is easy to test.
import type { Db, Org } from "../types";
import { userName } from "../views";
import { SERVICE_TYPE } from "./fleet";

export type ActivityKind = "job" | "order" | "crew" | "lead" | "van" | "money";
export const ACTIVITY_KINDS: { value: ActivityKind; label: string }[] = [
  { value: "job", label: "Jobs" }, { value: "order", label: "Materials" }, { value: "crew", label: "Crew" },
  { value: "lead", label: "Enquiries" }, { value: "van", label: "Vans" }, { value: "money", label: "Money" },
];
export type ActivityItem = { at: string; kind: ActivityKind; text: string; who?: string; href: string };

const noon = (day: string) => `${day}T12:00:00.000Z`; // date-only records (garage visits, fines) sort mid-day

export function companyActivity(db: Db, org: Org, opts: { since: string; owner: boolean; kind?: ActivityKind; limit?: number }): ActivityItem[] {
  const { since, owner, kind } = opts;
  const out: ActivityItem[] = [];
  const want = (k: ActivityKind) => !kind || kind === k;
  const add = (i: ActivityItem) => { if (i.at >= since) out.push(i); };
  const jobs = db.jobs.filter((j) => j.rooferId === org.id);
  const jobName = new Map(jobs.map((j) => [j.id, `${j.ref} ${j.title}`]));

  if (want("job")) for (const j of jobs) {
    add({ at: j.createdAt, kind: "job", text: `New job ${j.ref}: ${j.title}, ${j.town}`, href: `/r/jobs/${j.id}` });
    if (j.completedAt) add({ at: j.completedAt, kind: "job", text: `Job finished: ${j.ref} ${j.title}`, href: `/r/jobs/${j.id}` });
    for (const l of j.log ?? []) add({ at: l.at, kind: "job", text: `${j.ref}: ${l.text}`, who: l.by, href: `/r/jobs/${j.id}` });
  }
  if (want("order")) for (const o of db.orders.filter((x) => x.rooferId === org.id && x.updatedAt >= since)) {
    const sup = db.orgs.find((x) => x.id === o.supplierId)?.short ?? "supplier";
    for (const e of o.events) add({ at: e.at, kind: "order", text: `${o.id} (${sup}): ${e.text}`, who: userName(db, e.by), href: `/r/orders/${o.id}` });
  }
  if (want("order")) for (const o of db.outsideOrders.filter((x) => x.rooferId === org.id)) {
    const sup = db.outsideSuppliers.find((x) => x.id === o.supplierId)?.name ?? "supplier";
    for (const l of o.log) add({ at: l.at, kind: "order", text: `${o.ref} (${sup}): ${l.text.replace(/^Supplier: /, "")}`, href: "/r/orders#outside" });
  }
  if (want("crew")) {
    const names = new Map(db.workers.filter((w) => w.rooferId === org.id).map((w) => [w.id, w.name]));
    for (const t of db.timesheets.filter((x) => x.rooferId === org.id && x.clockIn >= since.slice(0, 10))) {
      const name = names.get(t.workerId) ?? "Someone";
      const job = jobName.get(t.jobId) ?? "a job";
      add({ at: t.clockIn, kind: "crew", text: `${name} clocked in at ${job}${t.self ? "" : " (by the office)"}`, href: "/r/timesheets" });
      if (t.clockOut) add({ at: t.clockOut, kind: "crew", text: `${name} clocked out of ${job}`, href: "/r/timesheets" });
    }
  }
  if (want("lead")) for (const r of db.serviceRequests) {
    const offer = r.offers.find((o) => o.rooferId === org.id);
    if (!offer) continue;
    const what = r.kind === "emergency" ? "Emergency call-out" : r.source === "page" ? "Lead from your quote page" : "New enquiry";
    add({ at: r.createdAt, kind: "lead", text: `${what} in ${r.town}`, href: "/r/enquiries" });
    if (offer.respondedAt && offer.status !== "sent") add({ at: offer.respondedAt, kind: "lead", text: `Enquiry in ${r.town} ${offer.status === "accepted" ? (offer.visitAt ? "booked in" : "accepted") : offer.status === "declined" ? "declined" : "withdrawn"}`, href: "/r/enquiries" });
  }
  if (want("van")) {
    const reg = new Map(db.vehicles.filter((v) => v.rooferId === org.id).map((v) => [v.id, v.reg]));
    for (const v of db.vehicles.filter((x) => x.rooferId === org.id)) add({ at: v.createdAt, kind: "van", text: `Van added: ${v.reg} ${v.make} ${v.model}`, href: `/r/vans/${v.id}` });
    for (const s of db.vanServices.filter((x) => x.rooferId === org.id && x.doneAt)) add({ at: noon(s.doneAt!), kind: "van", text: `${reg.get(s.vehicleId) ?? "Van"} back from ${s.garage}: ${SERVICE_TYPE[s.type]}`, href: `/r/vans/${s.vehicleId}` });
    for (const f of db.fines.filter((x) => x.rooferId === org.id)) add({ at: noon(f.date), kind: "van", text: `Fine on ${reg.get(f.vehicleId) ?? "a van"}: ${f.description}`, href: "/r/fines" });
  }
  if (owner && want("money")) {
    for (const e of db.expenses.filter((x) => x.rooferId === org.id && !x.auto)) add({ at: e.at, kind: "money", text: `Running cost: ${e.description} £${e.amount.toFixed(2)}`, who: e.by, href: "/r/costs" });
    for (const i of db.invoices.filter((x) => x.rooferId === org.id)) {
      const total = i.lines.reduce((s, l) => s + l.amount, 0);
      add({ at: i.issuedAt, kind: "money", text: `Invoice ${i.number} sent: £${total.toFixed(2)} + VAT`, href: "/r/money" });
      if (i.paidAt) add({ at: i.paidAt, kind: "money", text: `Invoice ${i.number} paid${i.paidVia ? ` (${i.paidVia})` : ""}`, href: "/r/money" });
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, opts.limit ?? 300);
}
