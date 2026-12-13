// Monthly trade statements: a supplier bills each roofing company once a month for everything that left the yard.
// Pure functions over the Db (no I/O), so pages, server actions, the daily run and tests all share them.
import type { Db, Order, Org, Statement, StatementOrder } from "../types";
import { DAY, effectiveLines, shippedAt } from "../engine";
import { gbp, ymd } from "../format";
import { queueMessage } from "./common";
import { r2, VAT_RATE } from "./money";
import { dealCredits } from "./posts";

export const DEFAULT_TERMS = 30; // days to pay a statement, unless the supplier sets its own
export const STATEMENT_CHASES = [7, 14, 30] as const;
export const STATEMENT_PAY_METHODS = ["Bank transfer", "Card", "Cheque", "Cash"] as const;
const SHIPPED: Order["status"][] = ["dispatched", "delivered", "collected"];

// ---------------- Months ----------------

/** The UK calendar month (YYYY-MM) an instant falls in. */
export const periodOf = (t: number | string) => ymd(typeof t === "string" ? Date.parse(t) : t).slice(0, 7);
/** The month before the one containing `now`. */
export function prevPeriod(now: number, back = 1): string {
  const [y, m] = periodOf(now).split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 - back, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
/** Last day of the month, YYYY-MM-DD. */
export function periodEnd(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return `${period}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}
const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
export const periodLabel = (period: string) => MONTH.format(new Date(`${period}-15T12:00:00Z`));
export const isPeriod = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

// ---------------- Money on one statement ----------------

export const statementGoods = (st: Pick<Statement, "orders">) => r2(st.orders.reduce((s, o) => s + o.net, 0));
export const statementNet = (st: Pick<Statement, "orders" | "adjustments">) => r2(statementGoods(st) + st.adjustments.reduce((s, a) => s + a.amount, 0));
/** Building materials are standard-rated: 20% VAT on the whole statement. */
export const statementVat = (st: Pick<Statement, "orders" | "adjustments">) => r2(statementNet(st) * VAT_RATE);
export const statementTotal = (st: Pick<Statement, "orders" | "adjustments">) => r2(statementNet(st) + statementVat(st));

export function statementDaysOverdue(st: Pick<Statement, "dueAt" | "paidAt" | "status">, now: number): number {
  if (st.paidAt || st.status !== "sent" || !st.dueAt) return 0;
  const d = Math.round((Date.parse(ymd(now)) - Date.parse(st.dueAt)) / DAY);
  return d > 0 ? d : 0;
}

export type StatementState = { kind: "draft" | "due" | "overdue" | "claimed" | "paid"; days: number; label: string; tone: "gray" | "blue" | "amber" | "red" | "green" | "violet" };
export function statementState(st: Statement, now: number): StatementState {
  if (st.paidAt) return { kind: "paid", days: 0, label: "Paid", tone: "green" };
  if (st.status === "draft") return { kind: "draft", days: 0, label: "Draft, not sent", tone: "gray" };
  if (st.rooferSaysPaid) return { kind: "claimed", days: 0, label: "Says paid: check the bank", tone: "violet" };
  const late = statementDaysOverdue(st, now);
  if (late > 0) return { kind: "overdue", days: late, label: `Overdue ${late} day${late === 1 ? "" : "s"}`, tone: late >= 14 ? "red" : "amber" };
  const left = st.dueAt ? Math.round((Date.parse(st.dueAt) - Date.parse(ymd(now))) / DAY) : 0;
  return { kind: "due", days: left, label: left === 0 ? "Due today" : `Due in ${left} day${left === 1 ? "" : "s"}`, tone: "blue" };
}

/** The same state, worded for the roofing company that owes the money. */
export function statementStateFor(st: Statement, now: number, side: "supplier" | "roofer"): StatementState {
  const s = statementState(st, now);
  return side === "roofer" && s.kind === "claimed" ? { ...s, label: "Paid: waiting for them to confirm" } : s;
}

// ---------------- What goes on a statement ----------------

const billed = (db: Db, supplierId: string) => new Set(db.statements.filter((s) => s.supplierId === supplierId).flatMap((s) => s.orders.map((o) => o.orderId)));
const shippedDay = (o: Order) => ymd(Date.parse(shippedAt(o)));

/**
 * Orders a supplier hasn't billed yet that left the yard on or before the end of `period`, per roofing company.
 * Orders with an open problem (short, damaged, wrong item) are held back until it's sorted, then go on the next one.
 */
export function unbilled(db: Db, supplierId: string, period: string, rooferId?: string): { ready: Order[]; held: Order[] } {
  const done = billed(db, supplierId);
  const end = periodEnd(period);
  const ready: Order[] = [];
  const held: Order[] = [];
  for (const o of db.orders) {
    if (o.supplierId !== supplierId || !SHIPPED.includes(o.status) || done.has(o.id) || (rooferId && o.rooferId !== rooferId)) continue;
    if (shippedDay(o) > end) continue;
    (o.issue?.open ? held : ready).push(o);
  }
  return { ready, held };
}

/** One order as it appears on a statement, priced now and frozen (what actually left the yard, at trade price). */
export function statementOrder(db: Db, o: Order): StatementOrder {
  const items = new Map<string, StatementOrder["items"][number]>();
  for (const e of o.lines.flatMap(effectiveLines)) {
    const p = db.products.find((x) => x.supplierId === o.supplierId && x.sku === e.sku);
    const it = items.get(e.sku) ?? { sku: e.sku, name: p?.name ?? e.sku, unit: p?.unit ?? "", qty: 0, price: p?.price ?? 0, amount: 0 };
    it.qty += e.qty;
    it.amount = r2(it.qty * it.price);
    items.set(e.sku, it);
  }
  const list = [...items.values()];
  return { orderId: o.id, date: shippedDay(o), jobRef: o.jobRef, siteAddress: o.siteAddress, items: list, net: r2(list.reduce((s, i) => s + i.amount, 0)) };
}

const maxStatementNo = (db: Db) => db.statements.reduce((m, s) => Math.max(m, Number(s.number.replace(/\D/g, "")) || 0), 0);

/** Make (and store) a draft statement for one roofing company, or null when nothing is waiting to be billed. Mutates db. */
export function makeStatement(db: Db, supplierId: string, rooferId: string, period: string, id: string, nowIso: string): Statement | null {
  const { ready } = unbilled(db, supplierId, period, rooferId);
  if (!ready.length) return null;
  const orders = ready.map((o) => statementOrder(db, o)).sort((a, b) => a.date.localeCompare(b.date) || a.orderId.localeCompare(b.orderId));
  db.counters.statement = Math.max(db.counters.statement ?? 1000, maxStatementNo(db)) + 1;
  // Deals the supplier ran on the feed: what each order saved goes on as its own credit line
  const credits = ready.flatMap((o) => dealCredits(db, o).map((c) => ({ desc: `Deal: ${c.title} · ${c.qty} × ${c.name} (order ${o.id})`, amount: -c.amount })));
  const st: Statement = { id, supplierId, rooferId, number: `ST-${db.counters.statement}`, period, createdAt: nowIso, status: "draft", orders, adjustments: credits, chases: [] };
  db.statements.push(st);
  return st;
}

/** Drafts for every roofing company with goods out in (or before) `period`. Returns the statements made. Mutates db. */
export function makeStatements(db: Db, supplierId: string, period: string, nowIso: string, newId: () => string): Statement[] {
  const roofers = [...new Set(unbilled(db, supplierId, period).ready.map((o) => o.rooferId))].filter((r) => db.orgs.some((o) => o.id === r && o.kind === "roofer"));
  return roofers.map((r) => makeStatement(db, supplierId, r, period, newId(), nowIso)).filter((s): s is Statement => !!s);
}

// ---------------- Telling the roofing company ----------------

const nameOf = (o: Org | undefined, fallback: string) => o?.name.replace(/ \(demo\)$/, "") ?? fallback;
const ownerOf = (db: Db, orgId: string) => db.users.find((u) => u.orgId === orgId && u.role === "owner");
const appUrl = (path: string) => `${(process.env.PUBLIC_SITE_URL ?? process.env.APP_URL ?? "").replace(/\/+$/, "")}${path}`;

/** In-app notice for the roofing company's owner, plus a text to their phone (or the company's). Returns channels used. */
function tellRoofer(db: Db, st: Statement, text: string, reason: string, nowIso: string, level: "info" | "action" | "warning" = "action"): string[] {
  const roofer = db.orgs.find((o) => o.id === st.rooferId);
  const owner = ownerOf(db, st.rooferId);
  db.notifications.unshift({ id: `stn${(++db.counters.id).toString(36)}`, at: nowIso, orgId: st.rooferId, roles: ["owner"], text, href: `/r/statements/${st.id}`, level, readBy: [] });
  const used = ["in-app"];
  const phone = owner?.phone || roofer?.phone;
  if (phone) {
    queueMessage(db, { orgId: st.supplierId, channel: "sms", to: phone, toName: owner?.name ?? nameOf(roofer, "Roofing company"), body: `${text} ${appUrl(`/r/statements/${st.id}`)}`.trim(), reason, ref: st.id }, nowIso);
    used.push("text");
  }
  return used;
}
function tellSupplier(db: Db, st: Statement, text: string, nowIso: string, level: "info" | "action" | "warning" = "info") {
  db.notifications.unshift({ id: `stn${(++db.counters.id).toString(36)}`, at: nowIso, orgId: st.supplierId, roles: ["manager"], text, href: `/s/statements/${st.id}`, level, readBy: [] });
}

/** Send a draft: dates it, sets the due date from the supplier's terms and tells the roofing company. Mutates db. */
export function sendStatement(db: Db, st: Statement, nowIso: string): string[] {
  const sup = db.orgs.find((o) => o.id === st.supplierId);
  st.status = "sent";
  st.issuedAt = nowIso;
  st.dueAt = ymd(Date.parse(nowIso) + (sup?.terms ?? DEFAULT_TERMS) * DAY);
  return tellRoofer(db, st, `${nameOf(sup, "Your supplier")}: your ${periodLabel(st.period)} statement ${st.number} is ready. ${gbp(statementTotal(st))} inc VAT, due by ${st.dueAt.split("-").reverse().join("/")}.`, "trade statement", nowIso, "info");
}

/** The roofing company says it has paid: the supplier is asked to check the bank and confirm. Mutates db. */
export function claimPaid(db: Db, st: Statement, by: string, method: string, nowIso: string) {
  st.rooferSaysPaid = { at: nowIso, by, method };
  const roofer = db.orgs.find((o) => o.id === st.rooferId);
  tellSupplier(db, st, `${nameOf(roofer, "A roofing company")} says they've paid statement ${st.number} (${gbp(statementTotal(st))}, ${method}). Check the bank and mark it paid.`, nowIso, "action");
}

// ---------------- Chasing ----------------

type Stage = Statement["chases"][number]["stage"];
export function statementChaseStage(st: Statement, now: number): Stage | null {
  const late = statementDaysOverdue(st, now);
  const s = [...STATEMENT_CHASES].reverse().find((d) => late >= d);
  return s ? (String(s) as Stage) : null;
}
function chaseText(db: Db, st: Statement, stage: Stage | "manual", now: number) {
  const sup = db.orgs.find((o) => o.id === st.supplierId);
  const who = nameOf(sup, "Your supplier");
  const late = statementDaysOverdue(st, now);
  const total = gbp(statementTotal(st));
  if (stage === "30") return `Final reminder from ${who}: statement ${st.number} (${total}) is ${late} days overdue. Please pay within 7 days or call ${sup?.phone ?? "us"}, or your account may be put on hold.`;
  if (stage === "14") return `${who}: statement ${st.number} (${total}) is now ${late} days overdue. Please arrange payment this week, or call ${sup?.phone ?? "us"} if there's a problem.`;
  return `A reminder from ${who}: statement ${st.number} for ${periodLabel(st.period)} (${total}) was due ${late ? `${late} days ago` : "today"}. If you've paid, thank you, please tap "We've paid" so we can match it.`;
}

/** The "Chase now" button: one reminder, recorded so the daily run doesn't repeat that stage. */
export function chaseStatement(db: Db, st: Statement, now: number): string[] {
  const stage = statementChaseStage(st, now);
  const nowIso = new Date(now).toISOString();
  const used = tellRoofer(db, st, chaseText(db, st, stage ?? "manual", now), stage ? `statement chase ${stage} days (manual)` : "statement reminder (manual)", nowIso, "warning");
  if (stage && !st.chases.some((c) => c.stage === stage)) st.chases.push({ at: nowIso, stage, channel: `${used.join(" + ")} (manual)` });
  return used;
}

/**
 * The daily run for suppliers. Idempotent, so running it twice in a day does nothing new.
 *  1. From the 1st of the month: draft statements for last month (once per month), and the manager is told to check and send them.
 *  2. Sent statements 7 / 14 / 30 days overdue: one reminder per stage to the roofing company (skipped while they say they've paid).
 * Only touches suppliers present in `db.orgs`, so a roofing company's own "run now" button never reaches a supplier's statements.
 */
export function automateStatements(db: Db, now: number): { drafted: number; chased: number } {
  const nowIso = new Date(now).toISOString();
  const period = prevPeriod(now);
  let drafted = 0;
  let chased = 0;
  const suppliers = db.orgs.filter((o) => o.kind === "supplier");
  for (const sup of suppliers) {
    if (sup.statementsDone && sup.statementsDone >= period) continue;
    const made = makeStatements(db, sup.id, period, nowIso, () => `st${(++db.counters.id).toString(36)}`);
    sup.statementsDone = period;
    if (made.length) {
      drafted += made.length;
      db.notifications.unshift({ id: `stn${(++db.counters.id).toString(36)}`, at: nowIso, orgId: sup.id, roles: ["manager"], text: `${made.length} statement${made.length === 1 ? "" : "s"} for ${periodLabel(period)} ready to check and send (${gbp(made.reduce((s, x) => s + statementTotal(x), 0))} inc VAT).`, href: "/s/statements?f=draft", level: "action", readBy: [] });
    }
  }
  const ids = new Set(suppliers.map((s) => s.id));
  const order: Stage[] = ["7", "14", "30"];
  for (const st of db.statements) {
    if (!ids.has(st.supplierId) || st.paidAt || st.rooferSaysPaid || st.status !== "sent") continue;
    const stage = statementChaseStage(st, now);
    if (!stage || st.chases.some((c) => order.indexOf(c.stage) >= order.indexOf(stage))) continue;
    const used = tellRoofer(db, st, chaseText(db, st, stage, now), `statement chase ${stage} days`, nowIso, "warning");
    st.chases.push({ at: nowIso, stage, channel: used.join(" + ") });
    const roofer = db.orgs.find((o) => o.id === st.rooferId);
    tellSupplier(db, st, `${st.number} to ${nameOf(roofer, "a roofing company")} is ${statementDaysOverdue(st, now)} days overdue: ${stage}-day reminder sent.`, nowIso, stage === "30" ? "warning" : "info");
    chased++;
  }
  return { drafted, chased };
}

// ---------------- Totals for the supplier's page ----------------

export type StatementTotals = { owed: number; owedCount: number; overdue: number; overdueCount: number; paidThisMonth: number; drafts: number; draftValue: number; claimed: number; onAccount: number };
export function statementTotals(db: Db, supplierId: string, now: number): StatementTotals {
  const t: StatementTotals = { owed: 0, owedCount: 0, overdue: 0, overdueCount: 0, paidThisMonth: 0, drafts: 0, draftValue: 0, claimed: 0, onAccount: 0 };
  const month = periodOf(now);
  for (const st of db.statements) {
    if (st.supplierId !== supplierId) continue;
    const total = statementTotal(st);
    if (st.paidAt) { if (periodOf(st.paidAt) === month) t.paidThisMonth += total; continue; }
    if (st.status === "draft") { t.drafts++; t.draftValue += total; continue; }
    t.owed += total; t.owedCount++;
    if (st.rooferSaysPaid) t.claimed++;
    else if (statementDaysOverdue(st, now) > 0) { t.overdue += total; t.overdueCount++; }
  }
  // Goods out this month that will go on next month's statements (ex VAT → inc VAT for a like-for-like figure)
  const { ready, held } = unbilled(db, supplierId, month);
  t.onAccount = r2([...ready, ...held].reduce((s, o) => s + statementOrder(db, o).net, 0) * (1 + VAT_RATE));
  for (const k of ["owed", "overdue", "paidThisMonth", "draftValue"] as const) t[k] = r2(t[k]);
  return t;
}

/** What a roofing company owes its suppliers on statements (for its Money pages). */
export function owedToSuppliers(db: Db, rooferId: string, now: number) {
  const mine = db.statements.filter((s) => s.rooferId === rooferId && s.status === "sent" && !s.paidAt);
  return { total: r2(mine.reduce((s, x) => s + statementTotal(x), 0)), count: mine.length, overdue: mine.filter((s) => !s.rooferSaysPaid && statementDaysOverdue(s, now) > 0).length };
}

// ---------------- Demo ----------------

/**
 * Demo only, once: last month's statements already sent on the 1st (some paid, one "says paid"), and the month before
 * paid except one that's overdue and was chased. Built from the demo's real order history, so the numbers add up.
 */
export function seedStatements(db: Db, now: number) {
  const suppliers = db.orgs.filter((o) => o.kind === "supplier");
  for (const sup of suppliers) {
    for (const back of [2, 1]) {
      const period = prevPeriod(now, back);
      const first = new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 1, 8, 0, 0)).toISOString(); // 1st of the next month, 8am
      const made = makeStatements(db, sup.id, period, first, () => `st${(++db.counters.id).toString(36)}`);
      made.forEach((st, i) => {
        st.status = "sent";
        st.issuedAt = first;
        st.dueAt = ymd(Date.parse(first) + (sup.terms ?? DEFAULT_TERMS) * DAY);
        const overdueOne = back === 2 && i === (made.length > 1 ? 1 : 0);
        if (back === 2 && !overdueOne) { st.paidAt = new Date(Date.parse(st.dueAt) - (3 + (i % 5)) * DAY).toISOString(); st.paidVia = "Bank transfer"; }
        if (overdueOne && statementDaysOverdue(st, now) >= 7) st.chases.push({ at: new Date(Date.parse(st.dueAt) + 7 * DAY + 8 * 3600_000).toISOString(), stage: "7", channel: "in-app + text" });
        if (back === 1 && i % 3 === 0 && i > 0) { st.paidAt = new Date(Date.parse(first) + (4 + i) * DAY).toISOString(); st.paidVia = "Bank transfer"; }
        if (back === 1 && i === 2) { const o = ownerOf(db, st.rooferId); st.rooferSaysPaid = { at: new Date(now - 2 * DAY).toISOString(), by: o?.name ?? "Owner", method: "Bank transfer" }; }
        if (st.paidAt && Date.parse(st.paidAt) > now) st.paidAt = new Date(now - DAY).toISOString();
      });
    }
    sup.statementsDone = prevPeriod(now);
  }
}
