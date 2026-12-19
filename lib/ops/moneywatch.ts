// Money watch: automatic checks across jobs, enquiries, hours, vans, costs, notices and materials orders, so no money
// slips away without the owner seeing it. Each finding says what, why it matters and how to fix it, links to the
// records behind it, and stays on the list until the owner marks it "checked, it's fine" or "look into it".
// Rules only, no guessing. Pure functions (no I/O).

import type { Lead } from "@/lib/types";
import type { Order } from "@/lib/orders/types";
import { addDays, daysBetween, fmtDay, gbp, today as todayUk } from "./format";
import { shiftHours, shiftPay } from "./hours";
import type { FleetDB } from "./types";

export type MoneyKind = "labour" | "unbilled" | "unbooked" | "noprice" | "discount" | "recharge" | "vancost" | "repeat" | "fuel" | "duplicate" | "order" | "norate";

export type MoneyFinding = {
  key: string; // stable id for the owner's answer
  kind: MoneyKind;
  level: "high" | "medium" | "low";
  title: string;
  why: string; // why it matters
  fix: string; // what to do about it
  amount?: number; // £ at stake, when there is a clear figure
  href: string; // the records behind it
  action: string; // label for the button that opens them
  verdict?: "investigate";
  at: string; // date it relates to (for sorting)
};

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export const KIND_LABEL: Record<MoneyKind, string> = {
  labour: "Labour cost",
  unbilled: "Not marked won",
  unbooked: "Won, not booked",
  noprice: "No price",
  discount: "Discount lost",
  recharge: "Could recharge",
  vancost: "Van costs",
  repeat: "Repeat repair",
  fuel: "Fuel",
  duplicate: "Double entry",
  order: "Materials order",
  norate: "No day rate",
};

/** Everything waiting for the owner. Ones marked fine drop off; "look into it" ones stay, flagged. */
export function moneyWatch(db: FleetDB, leads: Lead[], orders: Order[] | null, now: number, t = todayUk()): MoneyFinding[] {
  return moneyWatchSplit(db, leads, orders, now, t).open;
}

/** One pass for the Money watch page: what's waiting (incl. "look into it") and what the owner marked fine. */
export function moneyWatchSplit(db: FleetDB, leads: Lead[], orders: Order[] | null, now: number, t = todayUk()): { open: MoneyFinding[]; checked: MoneyFinding[] } {
  const checks = new Map(db.moneyChecks.map((c) => [c.key, c]));
  const rank = { high: 0, medium: 1, low: 2 } as const;
  const all = rawFindings(db, leads, orders, now, t).sort((a, b) => rank[a.level] - rank[b.level] || b.at.localeCompare(a.at));
  return {
    open: all.filter((f) => checks.get(f.key)?.verdict !== "ok").map((f) => (checks.get(f.key)?.verdict === "investigate" ? { ...f, verdict: "investigate" as const } : f)),
    checked: all.filter((f) => checks.get(f.key)?.verdict === "ok"),
  };
}

function rawFindings(db: FleetDB, leads: Lead[], orders: Order[] | null, now: number, t: string): MoneyFinding[] {
  const out: MoneyFinding[] = [];
  const recent = (d: string, days: number) => d >= addDays(t, -days) && d <= t;
  const leadById = new Map(leads.map((l) => [l.id, l]));
  const reg = (id?: string) => db.vehicles.find((v) => v.id === id)?.reg ?? "a van";

  // labour per job, worked out once (not a full scan of the timesheets for every job)
  const labour = new Map<string, { hours: number; cost: number }>();
  for (const ts of db.timesheets) {
    if (!ts.jobId) continue;
    const m = labour.get(ts.jobId) ?? { hours: 0, cost: 0 };
    m.hours += shiftHours(ts, now);
    m.cost += shiftPay(db, ts, now);
    labour.set(ts.jobId, m);
  }
  const booked = new Set(db.jobs.filter((j) => j.leadId && j.kind === "job" && j.status !== "cancelled").map((j) => j.leadId));

  // ---- jobs and enquiries ----
  for (const j of db.jobs.filter((x) => x.kind === "job" && x.status !== "cancelled")) {
    const raw = labour.get(j.id);
    const lab = { hours: r2(raw?.hours ?? 0), cost: r2(raw?.cost ?? 0) };
    if (j.value && lab.cost > 0) {
      const share = lab.cost / j.value;
      if (share >= 0.6)
        out.push({ key: `labour|${j.id}`, kind: "labour", level: share >= 1 ? "high" : "medium", at: j.date, amount: lab.cost, href: `/admin/jobs?show=job:${j.id}`, action: "Open the job",
          title: `${j.title}${j.customer ? ` for ${j.customer}` : ""}: labour is already ${gbp(lab.cost)} of the ${gbp(j.value)} price`,
          why: `${lab.hours.toLocaleString("en-GB", { maximumFractionDigits: 1 })} hours have been clocked on this job. That's ${Math.round(share * 100)}% of the price before materials${share >= 1 ? ", so it is losing money" : ""}.`,
          fix: "Check the hours booked to it are right, and whether there is extra work to charge for." });
    }
    if (j.status === "done" && !j.value)
      out.push({ key: `noprice|${j.id}`, kind: "noprice", level: "medium", at: j.endDate ?? j.date, href: `/admin/jobs?show=job:${j.id}`, action: "Open the job",
        title: `${j.title}${j.customer ? ` for ${j.customer}` : ""} is finished but has no price`,
        why: "With no price, it doesn't count in your takings or reports, and it's easy to forget to invoice.",
        fix: "Open the job and put in the agreed price, then invoice it." });
    const lead = j.leadId ? leadById.get(j.leadId) : undefined;
    if (lead && (j.status === "done" || j.status === "in_progress") && lead.status !== "won")
      out.push({ key: `unbilled|${j.id}`, kind: "unbilled", level: "medium", at: j.date, amount: j.value, href: `/admin/leads?lead=${lead.id}`, action: "Open the enquiry",
        title: `${lead.name}'s job is ${j.status === "done" ? "finished" : "under way"}, but the enquiry isn't marked won`,
        why: "Your win rate and takings figures leave it out, and it can look like a quote still waiting.",
        fix: "Mark the enquiry as won." });
  }
  for (const l of leads.filter((x) => x.status === "won")) {
    if (booked.has(l.id)) continue;
    const won = l.createdAt.slice(0, 10);
    if (!recent(won, 180)) continue;
    out.push({ key: `unbooked|${l.id}`, kind: "unbooked", level: "high", at: won, amount: l.noPrice ? undefined : r2((l.low + l.high) / 2), href: `/admin/leads?lead=${l.id}`, action: "Open the enquiry",
      title: `${l.name} said yes, but there's no job on the schedule`,
      why: "A won job that isn't booked in is the easiest money to lose: the customer waits, then goes elsewhere.",
      fix: "Book the job in from the enquiry (Book the job), with the vans and crew." });
  }

  // ---- notices ----
  for (const f of db.fines) {
    if (f.discountBy && f.discountBy < t && (f.status === "to_name" || f.status === "named") && recent(f.discountBy, 60))
      out.push({ key: `discount|${f.id}`, kind: "discount", level: "medium", at: f.discountBy, amount: r2(f.amount / 2), href: "/admin/fines?show=open&at=list", action: "Open the notice",
        title: `The reduced amount for notice ${f.ref} (${reg(f.vehicleId)}) ended ${daysBetween(f.discountBy, t)} days ago`,
        why: "Most notices halve if paid in the first 14 days. After that, the full amount is due.",
        fix: "Pay it, appeal it, or name the driver now before it goes up again." });
    if (f.status === "paid" && f.crewId && recent(f.date, 120))
      out.push({ key: `recharge|${f.id}`, kind: "recharge", level: "low", at: f.date, amount: f.amount, href: "/admin/fines", action: "Open the notice",
        title: `The company paid ${gbp(f.amount)} for notice ${f.ref}, and ${db.crew.find((c) => c.id === f.crewId)?.name ?? "a named driver"} was driving`,
        why: "If your rules say drivers pay their own parking and speeding notices, this money can be recharged.",
        fix: "If it should be recharged, mark it Recharged and take it back from the driver. If the company pays these, mark this fine." });
  }

  // ---- vans and costs ----
  for (const v of db.vehicles.filter((x) => x.status !== "off_road")) {
    const since = addDays(t, -89);
    const exp = db.expenses.filter((e) => e.vehicleId === v.id && e.date >= since && e.date <= t && !["insurance", "road_tax", "fuel", "fines", "parking", "equipment"].includes(e.category));
    const spend = r2(exp.reduce((s, e) => s + e.amount, 0));
    if (v.value > 0 && spend > Math.max(600, v.value * 0.15))
      out.push({ key: `vancost|${v.id}|${t.slice(0, 7)}`, kind: "vancost", level: "medium", at: t, amount: spend, href: `/admin/costs?show=van:${v.id}&at=all-costs`, action: "See its costs",
        title: `${v.reg} has cost ${gbp(spend)} in repairs and upkeep in 90 days, against a value of about ${gbp(v.value)}`,
        why: "When repairs climb past about 15% of what a van is worth in a quarter, it often costs less to replace it.",
        fix: "Look at what's been spent and get a price for a replacement before the next big repair." });
    const repairs = db.maintenance.filter((m) => m.vehicleId === v.id && m.type === "repair" && m.openedAt >= addDays(t, -120)).sort((a, b) => a.openedAt.localeCompare(b.openedAt));
    for (let i = 1; i < repairs.length; i++) {
      const a = repairs[i - 1], b = repairs[i];
      if (daysBetween(a.openedAt, b.openedAt) <= 60)
        out.push({ key: `repeat|${b.id}`, kind: "repeat", level: "low", at: b.openedAt, amount: r2(a.cost + b.cost), href: `/admin/maintenance?show=history&at=history`, action: "See the repairs",
          title: `${v.reg} went in for repairs twice in ${daysBetween(a.openedAt, b.openedAt)} days (${a.description}; ${b.description})`,
          why: "Repeat repairs close together can mean the first one wasn't done properly, and may be covered by the garage.",
          fix: "Ask the garage whether the second repair is linked to the first, and whether it's under their guarantee." });
    }
    // fuel spike: the last 30 days against the 3 months before
    const fuel = (from: string, to: string) => db.expenses.filter((e) => e.vehicleId === v.id && e.category === "fuel" && e.date >= from && e.date <= to).reduce((s, e) => s + e.amount, 0);
    const last30 = r2(fuel(addDays(t, -29), t));
    const before = fuel(addDays(t, -119), addDays(t, -30)) / 3;
    if (before > 50 && last30 > before * 1.5 && last30 - before > 100)
      out.push({ key: `fuel|${v.id}|${t.slice(0, 7)}`, kind: "fuel", level: "medium", at: t, amount: r2(last30 - before), href: `/admin/costs?show=van:${v.id}&at=all-costs`, action: "See its fuel",
        title: `Fuel for ${v.reg} is ${gbp(last30)} in the last 30 days, against about ${gbp(r2(before))} a month before`,
        why: "A sudden jump can be longer trips, a fault, or a fuel card used for something else.",
        fix: "Check the receipts and where the van has been working." });
    if (v.status === "in_garage") {
      const inGarage = db.maintenance.find((m) => m.vehicleId === v.id && m.status === "in_progress");
      if (inGarage) {
        const odd = db.expenses.filter((e) => e.vehicleId === v.id && e.category === "fuel" && e.date > inGarage.openedAt && e.date <= t);
        for (const e of odd)
          out.push({ key: `fuel|garage|${e.id}`, kind: "fuel", level: "high", at: e.date, amount: e.amount, href: `/admin/costs?show=van:${v.id}&at=all-costs`, action: "See the cost",
            title: `${gbp(e.amount)} of fuel was put on ${v.reg} on ${fmtDay(e.date)}, while it was in the garage`,
            why: "A van in the garage shouldn't be filling up, so the fuel may have gone into another vehicle.",
            fix: "Check the receipt and who used the fuel card." });
      }
    }
  }
  const seen = new Map<string, string>();
  for (const e of db.expenses.filter((x) => recent(x.date, 90)).sort((a, b) => a.id.localeCompare(b.id))) {
    const k = `${e.date}|${e.category}|${e.amount}|${e.vehicleId ?? ""}`;
    const first = seen.get(k);
    if (first)
      out.push({ key: `duplicate|${first}|${e.id}`, kind: "duplicate", level: "medium", at: e.date, amount: e.amount, href: `/admin/costs?show=${e.vehicleId ? `van:${e.vehicleId}` : "90"}&at=all-costs`, action: "See the costs",
        title: `Two ${e.category.replace("_", " ")} costs of ${gbp(e.amount)} on ${fmtDay(e.date)}${e.vehicleId ? ` for ${reg(e.vehicleId)}` : ""}`,
        why: "The same amount on the same day is often one receipt entered twice, which makes your costs look higher than they are.",
        fix: "If it's a double entry, delete one. If you really paid twice, ask for a refund." });
    else seen.set(k, e.id);
  }

  // ---- hours with no pay rate ----
  for (const c of db.crew.filter((x) => !x.dayRate)) {
    const ts = db.timesheets.filter((x) => x.crewId === c.id && !x.rate && recent(x.date, 31) && shiftHours(x, now) > 0);
    if (ts.length)
      out.push({ key: `norate|${c.id}`, kind: "norate", level: "low", at: t, href: `/admin/crew/${c.id}?show=edit`, action: "Add their day rate",
        title: `${c.name} has ${ts.length} shift${ts.length === 1 ? "" : "s"} on the clock but no day rate`,
        why: "Without a day rate, their pay and the labour cost of their jobs show as £0.",
        fix: "Add their day rate on their page." });
  }

  // ---- materials orders ----
  for (const o of orders ?? []) {
    if (o.status === "declined" || o.status === "failed")
      out.push({ key: `order|${o.id}|${o.status}`, kind: "order", level: "high", at: o.deliverBy, href: "/admin/orders", action: "Open the order",
        title: `Order ${o.ref} to ${o.supplierName} for ${o.site.name} ${o.status === "declined" ? "was turned down" : "didn't send"}`,
        why: "The crew may turn up on site with no materials, and a lost day costs wages for nothing.",
        fix: o.status === "declined" ? "Ring the supplier, or order from another one." : "Check the supplier's details and send it again, or ring the order through." });
    else if (o.status === "sent" && o.deliverBy <= addDays(t, 2) && o.deliverBy >= addDays(t, -14))
      out.push({ key: `order|${o.id}|unconfirmed`, kind: "order", level: o.deliverBy < t ? "high" : "medium", at: o.deliverBy, href: "/admin/orders", action: "Open the order",
        title: `${o.supplierName} hasn't confirmed order ${o.ref} for ${o.site.name}, ${o.deliverBy < t ? "which was due" : "due"} ${o.deliverBy === t ? "today" : `on ${fmtDay(o.deliverBy)}`}`,
        why: "If it doesn't turn up, the crew stand on site with nothing to fit.",
        fix: "Ring the supplier to confirm the delivery." });
  }

  return out;
}
