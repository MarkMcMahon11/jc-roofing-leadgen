import { gbp } from "../format";
// Money for roofing companies: invoice maths, VAT, payment chasing, CIS and accountant exports.
// Pure functions over the Db (no I/O) so they run in pages, server actions, background jobs and tests alike.
import { createHash } from "node:crypto";
import type { Customer, Db, Invoice, Job, Org, Worker } from "../types";
import { dateOnly, ymd } from "../format";
import { queueMessage } from "./common";

const DAY = 86_400_000;
export const VAT_RATE = 0.2;
export const DEFAULT_DEPOSIT_PCT = 30;
export const DEFAULT_DUE_DAYS = { deposit: 7, stage: 14, final: 14 } as const;
export const CHASE_STAGES = [7, 14, 30] as const;
export const REVERSE_CHARGE_WORDING = "Customer to account to HMRC for the reverse charge";
export const PAY_METHODS = ["Bank transfer", "Card (pay link)", "Cash", "Cheque"] as const;

/** Round to whole pence (avoids 0.1 + 0.2 style float drift). */
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ---------------- One invoice ----------------

export const invoiceNet = (inv: Pick<Invoice, "lines">) => r2(inv.lines.reduce((s, l) => s + l.amount, 0));
/** VAT charged on the invoice. Reverse charge and "none" charge no VAT. */
export const invoiceVat = (inv: Pick<Invoice, "lines" | "vat">) => (inv.vat === "standard" ? r2(invoiceNet(inv) * VAT_RATE) : 0);
export const invoiceTotal = (inv: Pick<Invoice, "lines" | "vat">) => r2(invoiceNet(inv) + invoiceVat(inv));
/** VAT the customer accounts for themselves under the domestic reverse charge (shown for information, not charged). */
export const reverseChargeVat = (inv: Pick<Invoice, "lines" | "vat">) => (inv.vat === "reverse_charge" ? r2(invoiceNet(inv) * VAT_RATE) : 0);

export const VAT_LABEL: Record<Invoice["vat"], string> = { standard: "VAT 20%", reverse_charge: "Reverse charge", none: "No VAT" };
export const KIND_LABEL: Record<Invoice["kind"], string> = { deposit: "Deposit", stage: "Stage payment", final: "Final" };

/** Whole days past the due date, in UK calendar days (0 if not yet due or paid). */
export function daysOverdue(inv: Pick<Invoice, "dueAt" | "paidAt">, now: number): number {
  if (inv.paidAt) return 0;
  const d = Math.round((Date.parse(ymd(now)) - Date.parse(inv.dueAt.slice(0, 10))) / DAY);
  return d > 0 ? d : 0;
}

export type InvoiceState = { kind: "paid" | "due" | "overdue"; days: number; label: string; tone: "green" | "blue" | "amber" | "red" };
export function invoiceState(inv: Invoice, now: number): InvoiceState {
  if (inv.paidAt) return { kind: "paid", days: 0, label: "Paid", tone: "green" };
  const late = daysOverdue(inv, now);
  if (late > 0) return { kind: "overdue", days: late, label: `Overdue ${late} day${late === 1 ? "" : "s"}`, tone: late >= 14 ? "red" : "amber" };
  const left = Math.round((Date.parse(inv.dueAt.slice(0, 10)) - Date.parse(ymd(now))) / DAY);
  return { kind: "due", days: left, label: left === 0 ? "Due today" : `Due in ${left} day${left === 1 ? "" : "s"}`, tone: "blue" };
}

/** Unguessable link token for the customer's invoice page (no login). Derived, so nothing extra is stored. */
export function invoiceToken(inv: Pick<Invoice, "id">): string {
  return createHash("sha256").update(`${inv.id}|${process.env.SESSION_SECRET ?? "dev"}`).digest("hex").slice(0, 24);
}
export function findInvoiceByToken(db: Db, token: string): Invoice | undefined {
  if (!/^[a-f0-9]{24}$/.test(token)) return undefined;
  return db.invoices.find((i) => invoiceToken(i) === token);
}
export const invoiceLink = (inv: Pick<Invoice, "id">) => `${(process.env.PUBLIC_SITE_URL ?? process.env.APP_URL ?? "").replace(/\/+$/, "")}/i/${invoiceToken(inv)}`;

// ---------------- Per job ----------------

export const invoicesForJob = (db: Db, job: Job) => db.invoices.filter((i) => i.jobId === job.id && i.rooferId === job.rooferId);
/** £ ex VAT already invoiced for a job (paid or not). */
export const invoicedForJob = (db: Db, job: Job) => r2(invoicesForJob(db, job).reduce((s, i) => s + invoiceNet(i), 0));
export const depositAmount = (quote: number, pct = DEFAULT_DEPOSIT_PCT) => r2((quote * pct) / 100);
/** Final invoice = quote minus everything already invoiced (never negative). */
export const finalAmount = (db: Db, job: Job) => Math.max(0, r2(job.quoteValue - invoicedForJob(db, job)));

export type RaiseInput = { kind: Invoice["kind"]; pct?: number; vat: Invoice["vat"]; dueDays?: number; desc?: string };

/** £ ex VAT for a new invoice of this kind on this job. Throws a readable Error when it can't be raised. */
export function amountFor(db: Db, job: Job, v: Pick<RaiseInput, "kind" | "pct">): number {
  const left = finalAmount(db, job);
  if (v.kind === "final") return left;
  const pct = v.pct ?? DEFAULT_DEPOSIT_PCT;
  if (!(pct > 0 && pct <= 100)) throw new Error("Percentage must be between 1 and 100.");
  return Math.min(left, depositAmount(job.quoteValue, pct));
}

/** Creates (and stores) an invoice for a job. Mutates db. Numbers come from db.counters.invoice, so they run in order. */
export function raiseInvoice(db: Db, job: Job, v: RaiseInput, id: string, nowIso: string): Invoice {
  const amount = amountFor(db, job, v);
  if (amount <= 0) throw new Error("Nothing left to invoice on this job: the quote is fully invoiced.");
  const dueDays = v.dueDays ?? DEFAULT_DUE_DAYS[v.kind];
  const pct = v.pct ?? DEFAULT_DEPOSIT_PCT;
  const desc = v.desc?.trim() || (v.kind === "final" ? `Final account — ${job.title}, ${job.address}` : v.kind === "deposit" ? `${pct}% deposit — ${job.title}` : `Stage payment (${pct}%) — ${job.title}`);
  db.counters.invoice = Math.max(db.counters.invoice ?? 1000, maxInvoiceNo(db)) + 1;
  const inv: Invoice = {
    id, rooferId: job.rooferId, jobId: job.id, customerId: job.customerId, number: `INV-${db.counters.invoice}`, kind: v.kind,
    lines: [{ desc, amount }], vat: v.vat, issuedAt: nowIso, dueAt: ymd(Date.parse(nowIso) + dueDays * DAY), chases: [],
  };
  db.invoices.push(inv);
  return inv;
}
const maxInvoiceNo = (db: Db) => db.invoices.reduce((m, i) => Math.max(m, Number(i.number.replace(/\D/g, "")) || 0), 0);

// ---------------- Totals ----------------

const monthOf = (t: number) => ymd(t).slice(0, 7);
/** Calendar VAT quarter containing `now`: [start, end] as YYYY-MM-DD. */
export function vatQuarter(now: number): { from: string; to: string; label: string } {
  const [y, m] = ymd(now).split("-").map(Number);
  const q = Math.floor((m - 1) / 3);
  const from = `${y}-${String(q * 3 + 1).padStart(2, "0")}-01`;
  const endM = q * 3 + 3;
  const to = `${y}-${String(endM).padStart(2, "0")}-${new Date(Date.UTC(y, endM, 0)).getUTCDate()}`;
  return { from, to, label: `${["Jan–Mar", "Apr–Jun", "Jul–Sep", "Oct–Dec"][q]} ${y}` };
}

export type MoneyTotals = { outstanding: number; overdue: number; overdueCount: number; unpaidCount: number; paidThisMonth: number; vatThisQuarter: number; quarterLabel: string };
export function moneyTotals(db: Db, rooferId: string, now: number): MoneyTotals {
  const mine = db.invoices.filter((i) => i.rooferId === rooferId);
  const month = monthOf(now);
  const q = vatQuarter(now);
  const t: MoneyTotals = { outstanding: 0, overdue: 0, overdueCount: 0, unpaidCount: 0, paidThisMonth: 0, vatThisQuarter: 0, quarterLabel: q.label };
  for (const i of mine) {
    const total = invoiceTotal(i);
    if (!i.paidAt) {
      t.outstanding += total;
      t.unpaidCount++;
      if (daysOverdue(i, now) > 0) { t.overdue += total; t.overdueCount++; }
    } else if (monthOf(Date.parse(i.paidAt)) === month) t.paidThisMonth += total;
    const issued = ymd(Date.parse(i.issuedAt));
    if (issued >= q.from && issued <= q.to) t.vatThisQuarter += invoiceVat(i);
  }
  t.outstanding = r2(t.outstanding); t.overdue = r2(t.overdue); t.paidThisMonth = r2(t.paidThisMonth); t.vatThisQuarter = r2(t.vatThisQuarter);
  return t;
}

// ---------------- Payment chasing ----------------

type Stage = Invoice["chases"][number]["stage"];
/** The chase stage an invoice has reached (highest of 7/14/30 days overdue), or null. */
export function chaseStageFor(inv: Invoice, now: number): Stage | null {
  const late = daysOverdue(inv, now);
  const s = [...CHASE_STAGES].reverse().find((d) => late >= d);
  return s ? (String(s) as Stage) : null;
}

function chaseText(db: Db, inv: Invoice, stage: Stage | "manual", now: number) {
  const org = db.orgs.find((o) => o.id === inv.rooferId);
  const company = org?.name.replace(/ \(demo\)$/, "") ?? "Your roofer";
  const total = invoiceTotal(inv).toFixed(2);
  const late = daysOverdue(inv, now);
  const link = invoiceLink(inv);
  const first = db.customers.find((c) => c.id === inv.customerId)?.name.split(" ")[0] ?? "there";
  const body =
    stage === "7" || stage === "manual"
      ? `Hi ${first}, a friendly reminder from ${company}: invoice ${inv.number} for £${total} was due on ${inv.dueAt}${late ? ` (${late} days ago)` : ""}. If you've already paid, thank you and please ignore this. View or pay: ${link}`
      : stage === "14"
        ? `Hi ${first}, invoice ${inv.number} from ${company} for £${total} is now ${late} days overdue. Please arrange payment this week, or call us on ${org?.phone ?? "our office"} if there's a problem. ${link}`
        : `Hi ${first}, final reminder: invoice ${inv.number} from ${company} for £${total} is ${late} days overdue. Please pay within 7 days or contact us on ${org?.phone ?? "our office"} to agree a plan, otherwise we will have to take further steps to recover the debt. ${link}`;
  const subject = stage === "30" ? `Final reminder: invoice ${inv.number} overdue` : stage === "14" ? `Invoice ${inv.number} is overdue` : `Reminder: invoice ${inv.number}`;
  return { body, subject };
}

/** Queue an SMS and an email to the invoice's customer. Returns the channels used. */
function messageCustomer(db: Db, inv: Invoice, cust: Customer | undefined, body: string, subject: string, reason: string, nowIso: string): string[] {
  if (!cust) return [];
  const used: string[] = [];
  if (cust.phone) { queueMessage(db, { orgId: inv.rooferId, channel: "sms", to: cust.phone, toName: cust.name, body, reason, ref: inv.id }, nowIso); used.push("sms"); }
  if (cust.email) { queueMessage(db, { orgId: inv.rooferId, channel: "email", to: cust.email, toName: cust.name, subject, body, reason, ref: inv.id }, nowIso); used.push("email"); }
  return used;
}

/** Send one chase now (the "Chase now" button). Records the stage reached so the automation won't repeat it. */
export function chaseNow(db: Db, inv: Invoice, now: number): string[] {
  const stage = chaseStageFor(inv, now);
  const { body, subject } = chaseText(db, inv, stage ?? "manual", now);
  const nowIso = new Date(now).toISOString();
  const used = messageCustomer(db, inv, db.customers.find((c) => c.id === inv.customerId), body, subject, stage ? `payment chase ${stage} days (manual)` : "payment reminder (manual)", nowIso);
  if (used.length && stage && !inv.chases.some((c) => c.stage === stage)) inv.chases.push({ at: nowIso, stage, channel: `${used.join(" + ")} (manual)` });
  return used;
}

/**
 * Automatic payment chasing for every roofer. For each unpaid invoice 7 / 14 / 30 days past due, sends the chase
 * for the highest stage reached (polite → firmer → final) unless that stage — or a later one — was already sent.
 * Never sends three at once for an invoice that skipped stages. Idempotent. Mutates db. Returns chases sent.
 */
export function automateMoney(db: Db, now: number): number {
  let sent = 0;
  const order: Stage[] = ["7", "14", "30"];
  for (const inv of db.invoices) {
    if (inv.paidAt) continue;
    const stage = chaseStageFor(inv, now);
    if (!stage) continue;
    if (inv.chases.some((c) => order.indexOf(c.stage) >= order.indexOf(stage))) continue;
    const nowIso = new Date(now).toISOString();
    const { body, subject } = chaseText(db, inv, stage, now);
    const used = messageCustomer(db, inv, db.customers.find((c) => c.id === inv.customerId), body, subject, `payment chase ${stage} days`, nowIso);
    inv.chases.push({ at: nowIso, stage, channel: used.length ? used.join(" + ") : "no contact details" });
    sent++;
  }
  return sent;
}

/** Re-send the invoice link to the customer (sms + email). */
export function resendInvoice(db: Db, inv: Invoice, now: number): string[] {
  const org = db.orgs.find((o) => o.id === inv.rooferId);
  const company = org?.name.replace(/ \(demo\)$/, "") ?? "Your roofer";
  const body = `Hi, here is invoice ${inv.number} from ${company} for ${gbp(invoiceTotal(inv))}, due ${inv.dueAt}. View or pay: ${invoiceLink(inv)}`;
  return messageCustomer(db, inv, db.customers.find((c) => c.id === inv.customerId), body, `Invoice ${inv.number} from ${company}`, "invoice sent", new Date(now).toISOString());
}

// ---------------- Dashboard alerts ----------------

export type MoneyAlert = { text: string; href: string; level: "info" | "action" | "warning" };
export function moneyAlerts(db: Db, rooferId: string, now: number): MoneyAlert[] {
  const out: MoneyAlert[] = [];
  const t = moneyTotals(db, rooferId, now);
  if (t.overdueCount) out.push({ text: `${t.overdueCount} invoice${t.overdueCount === 1 ? "" : "s"} overdue — ${gbp(t.overdue)} owed`, href: "/r/money?f=overdue", level: "warning" });
  const today = ymd(now), soon = ymd(now + 3 * DAY);
  const dueSoon = db.invoices.filter((i) => i.rooferId === rooferId && !i.paidAt && i.dueAt >= today && i.dueAt <= soon);
  if (dueSoon.length) out.push({ text: `${dueSoon.length} invoice${dueSoon.length === 1 ? "" : "s"} due in the next 3 days`, href: "/r/money?f=unpaid", level: "info" });
  for (const j of db.jobs.filter((x) => x.rooferId === rooferId && x.status === "complete" && x.quoteValue > 0)) {
    const left = finalAmount(db, j);
    if (left > 0) out.push({ text: `${j.ref} is finished — raise the final invoice (${gbp(left)} left)`, href: `/r/jobs/${j.id}`, level: "action" });
  }
  const [y, m, d] = today.split("-").map(Number);
  if (d >= 6 && d <= 19) {
    const month = `${y}-${String(m).padStart(2, "0")}`;
    const cis = cisMonth(db, rooferId, month);
    const done = cis.record?.filedAt && (cis.record.paidAt || !cis.totals.deduction);
    if (cis.rows.length && !done) out.push({ text: `CIS return for the month to 5th due by the 19th — deductions ${gbp(cis.totals.deduction)}`, href: `/r/money/cis?m=${month}`, level: "action" });
    const missing = cis.rows.filter((r) => r.problems.length);
    if (missing.length && !done) out.push({ text: `${missing.map((r) => r.worker.name).join(", ")}: missing a UTR or HMRC verification for the CIS return`, href: `/r/money/cis?m=${month}`, level: "warning" });
  }
  return out;
}

// ---------------- CIS (Construction Industry Scheme) ----------------

export const CIS_RATE: Record<NonNullable<Worker["cis"]>["status"], number> = { gross: 0, net20: 0.2, net30: 0.3 };
export const CIS_LABEL: Record<NonNullable<Worker["cis"]>["status"], string> = { gross: "Gross (0%)", net20: "Standard (20%)", net30: "Unverified (30%)" };

/** CIS tax month ending on the 5th of `month` (YYYY-MM): 6th of the previous month to the 5th. Return due by the 19th. */
export function cisPeriod(month: string) {
  const [y, m] = month.split("-").map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 6));
  return { from: prev.toISOString().slice(0, 10), to: `${month}-05`, due: `${month}-19` };
}
/** The latest tax month that has already ended (month whose 5th is today or earlier). */
export function lastCisMonth(now: number) {
  const [y, m, d] = ymd(now).split("-").map(Number);
  const t = d > 5 ? new Date(Date.UTC(y, m - 1, 1)) : new Date(Date.UTC(y, m - 2, 1));
  return t.toISOString().slice(0, 7);
}

export type CisRow = { worker: Worker; hours: number; days: number; gross: number; materials: number; total: number; rate: number; deduction: number; net: number; sentAt?: string; problems: string[] };
export const cisDeduction = (gross: number, status: NonNullable<Worker["cis"]>["status"]) => r2(gross * CIS_RATE[status]);

/** What a subcontractor's CIS record is missing (the return needs a UTR; HMRC's verification number shows the rate is right). */
export function cisProblems(w: Worker): string[] {
  const out: string[] = [];
  if (!w.cis?.utr) out.push("No UTR: HMRC needs it on the return");
  if (!w.cis?.verification) out.push(w.cis?.status === "net30" || !w.cis ? "Not verified with HMRC: 30% has to be taken" : "No HMRC verification number on file: verify before paying");
  return out;
}

export const cisRecord = (db: Db, orgId: string, month: string) => (db.cisMonths ?? []).find((c) => c.orgId === orgId && c.month === month);

export function cisMonth(db: Db, rooferId: string, month: string): { rows: CisRow[]; totals: { gross: number; materials: number; total: number; deduction: number; net: number }; period: ReturnType<typeof cisPeriod>; record?: ReturnType<typeof cisRecord> } {
  const period = cisPeriod(month);
  const record = cisRecord(db, rooferId, month);
  const rows: CisRow[] = [];
  for (const w of db.workers.filter((x) => x.rooferId === rooferId && x.kind === "subcontractor")) {
    const ts = db.timesheets.filter((t) => t.workerId === w.id && t.rooferId === rooferId && t.clockOut && t.date >= period.from && t.date <= period.to);
    const ms = ts.reduce((s, t) => s + Math.max(0, Date.parse(t.clockOut!) - Date.parse(t.clockIn)), 0);
    const materials = r2(record?.materials.find((m) => m.workerId === w.id)?.amount ?? 0);
    if (!ms && !materials) continue;
    const hours = r2(ms / 3_600_000);
    const gross = r2(ts.reduce((s, t) => s + (Math.max(0, Date.parse(t.clockOut!) - Date.parse(t.clockIn)) / 3_600_000 / 8) * (t.rate ?? w.dayRate), 0)); // each shift at the rate it was worked
    const status = w.cis?.status ?? "net30"; // no verification on file → higher rate
    const deduction = cisDeduction(gross, status); // labour only: never on materials (or VAT)
    const total = r2(gross + materials);
    rows.push({ worker: w, hours, days: r2(hours / 8), gross, materials, total, rate: CIS_RATE[status], deduction, net: r2(total - deduction), sentAt: record?.sent.find((x) => x.workerId === w.id)?.at, problems: cisProblems(w) });
  }
  rows.sort((a, b) => a.worker.name.localeCompare(b.worker.name));
  const totals = rows.reduce((s, r) => ({ gross: r2(s.gross + r.gross), materials: r2(s.materials + r.materials), total: r2(s.total + r.total), deduction: r2(s.deduction + r.deduction), net: r2(s.net + r.net) }), { gross: 0, materials: 0, total: 0, deduction: 0, net: 0 });
  return { rows, totals, period, record };
}

/** The steps for the month's CIS300 return, ticked off from what the app knows. */
export function cisChecklist(db: Db, org: Org, month: string, now: number) {
  const { rows, record, period } = cisMonth(db, org.id, month);
  const ended = ymd(now) > period.to;
  return [
    { key: "ended", done: ended, text: ended ? `Tax month ended on ${dateOnly(period.to)}` : `Tax month still running until ${dateOnly(period.to)}: figures can still change` },
    { key: "records", done: rows.every((r) => !r.problems.length), text: rows.some((r) => r.problems.length) ? `${rows.filter((r) => r.problems.length).length} subcontractor${rows.filter((r) => r.problems.length).length === 1 ? "" : "s"} missing a UTR or HMRC verification` : "Every subcontractor has a UTR and HMRC verification" },
    { key: "ref", done: !!org.cisRef, text: org.cisRef ? `Employer reference ${org.cisRef} on the statements` : "Add your employer (PAYE) reference for the statements" },
    { key: "materials", done: true, text: "Materials subcontractors supplied are entered (no CIS on these)" },
    { key: "statements", done: rows.length > 0 && rows.every((r) => r.sentAt), text: rows.length ? `Statements sent to ${rows.filter((r) => r.sentAt).length} of ${rows.length} subcontractors (due by ${dateOnly(period.due)})` : "No statements needed: no subcontractors paid this month" },
    { key: "filed", done: !!record?.filedAt, text: record?.filedAt ? `CIS300 return filed on ${dateOnly(record.filedAt.slice(0, 10))}` : `File the CIS300 return with HMRC by ${dateOnly(period.due)} (HMRC online or your payroll software)` },
    { key: "paid", done: !!record?.paidAt || (!!record?.filedAt && !rows.some((r) => r.deduction)), text: record?.paidAt ? `Deductions paid to HMRC on ${dateOnly(record.paidAt.slice(0, 10))}` : `Pay the deductions to HMRC by the 22nd (by bank transfer)` },
  ];
}

// ---------------- CSV exports ----------------

/** One CSV cell: quoted when needed, and text that a spreadsheet would run as a formula is neutralised. */
export function csvCell(v: string | number | undefined): string {
  if (v === undefined) return "";
  if (typeof v === "number") return String(v);
  let s = v;
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const csv = (rows: (string | number | undefined)[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
export const ukDate = (isoOrYmd: string) => { const [y, m, d] = isoOrYmd.length > 10 ? ymd(Date.parse(isoOrYmd)).split("-") : isoOrYmd.split("-"); return `${d}/${m}/${y}`; };

const XERO_TAX: Record<Invoice["vat"], string> = { standard: "20% (VAT on Income)", reverse_charge: "Domestic Reverse Charge @ 20% (VAT on Income)", none: "No VAT" };
const QB_TAX: Record<Invoice["vat"], string> = { standard: "20.0% S", reverse_charge: "20.0% RC CIS", none: "No VAT" };

/** Xero "Sales invoice" import CSV (one row per invoice line). */
export function xeroCsv(db: Db, rooferId: string): string {
  const rows: (string | number | undefined)[][] = [["*ContactName", "EmailAddress", "*InvoiceNumber", "*InvoiceDate", "*DueDate", "Description", "*Quantity", "*UnitAmount", "*AccountCode", "*TaxType"]];
  for (const i of sortedInvoices(db, rooferId)) {
    const c = db.customers.find((x) => x.id === i.customerId);
    for (const l of i.lines) rows.push([c?.name ?? "Customer", c?.email ?? "", i.number, ukDate(i.issuedAt), ukDate(i.dueAt), l.desc, 1, r2(l.amount), "200", XERO_TAX[i.vat]]);
  }
  return csv(rows);
}
/** QuickBooks Online invoice import CSV. */
export function quickbooksCsv(db: Db, rooferId: string): string {
  const rows: (string | number | undefined)[][] = [["InvoiceNo", "Customer", "Email", "InvoiceDate", "DueDate", "Item(Product/Service)", "ItemDescription", "ItemQuantity", "ItemRate", "ItemAmount", "ItemTaxCode", "ItemTaxAmount"]];
  for (const i of sortedInvoices(db, rooferId)) {
    const c = db.customers.find((x) => x.id === i.customerId);
    for (const l of i.lines) rows.push([i.number, c?.name ?? "Customer", c?.email ?? "", ukDate(i.issuedAt), ukDate(i.dueAt), "Roofing services", l.desc, 1, r2(l.amount), r2(l.amount), QB_TAX[i.vat], i.vat === "standard" ? r2(l.amount * VAT_RATE) : 0]);
  }
  return csv(rows);
}
export function cisCsv(db: Db, rooferId: string, month: string): string {
  const { rows, totals, period } = cisMonth(db, rooferId, month);
  return csv([
    ["Tax month", `${period.from} to ${period.to}`, "Return due", period.due],
    ["Subcontractor", "UTR", "Verification number", "CIS status", "Hours", "Labour", "Materials (no CIS)", "Total paid before CIS", "Deduction rate", "CIS deducted", "Net paid"],
    ...rows.map((r) => [r.worker.name, r.worker.cis?.utr ?? "", r.worker.cis?.verification ?? "", r.worker.cis?.status ?? "unverified", r.hours, r.gross, r.materials, r.total, `${r.rate * 100}%`, r.deduction, r.net]),
    ["Total", "", "", "", "", totals.gross, totals.materials, totals.total, "", totals.deduction, totals.net],
  ]);
}
const sortedInvoices = (db: Db, rooferId: string) => db.invoices.filter((i) => i.rooferId === rooferId).sort((a, b) => a.issuedAt.localeCompare(b.issuedAt));
