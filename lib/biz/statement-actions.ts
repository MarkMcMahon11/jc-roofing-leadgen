"use server";
import { z } from "zod";
import { act, fail, no, nextId, type Result } from "../act";
import {
  chaseStatement as chase, claimPaid, isPeriod, makeStatements as make, periodOf, sendStatement as send,
  STATEMENT_PAY_METHODS, statementTotal,
} from "./statements";
import type { Db, Org, User } from "../types";
import { companyName } from "./common";
import { SAGE_DEFAULTS, SAGE_NOMINAL, SAGE_REF, sageCustomers } from "./sage";

const ID = z.string().min(1).max(40);

function supplierManager(user: User, org: Org) {
  if (org.kind !== "supplier" || user.role !== "manager") no("Only the manager handles statements and money.");
}
const mine = (db: Db, org: Org, id: string) => db.statements.find((s) => s.id === id && s.supplierId === org.id) ?? no("Statement not found.");

/** "Make statements for <month>": a draft for every roofing company with goods out that month (or earlier, unbilled). */
export async function makeStatements(period: string): Promise<Result> {
  if (!isPeriod(period)) return fail("Pick a month.");
  return act((db, { user, org }, now) => {
    supplierManager(user, org);
    if (period >= periodOf(now)) no("This month isn't over yet: statements are made once the month has ended.");
    const made = make(db, org.id, period, now, () => nextId(db, "st"));
    if (!made.length) no("Nothing to bill: every order up to then is already on a statement (or held back with an open problem).");
    return String(made.length);
  });
}

export async function sendStatement(id: string): Promise<Result> {
  if (!ID.safeParse(id).success) return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    supplierManager(user, org);
    const st = mine(db, org, id);
    if (st.status !== "draft") no("Already sent.");
    if (!(statementTotal(st) > 0)) no("This statement is £0: add an order or delete it.");
    send(db, st, now);
  });
}

/** Send every draft at once (the usual 1st-of-the-month job). */
export async function sendAllDrafts(): Promise<Result> {
  return act((db, { user, org }, now) => {
    supplierManager(user, org);
    const drafts = db.statements.filter((s) => s.supplierId === org.id && s.status === "draft" && statementTotal(s) > 0);
    if (!drafts.length) no("No drafts to send.");
    for (const st of drafts) send(db, st, now);
    return String(drafts.length);
  });
}

/** Delete a draft: its orders go back to "not billed" and land on the next statement made. */
export async function deleteDraft(id: string): Promise<Result> {
  if (!ID.safeParse(id).success) return fail("Invalid request.");
  return act((db, { user, org }) => {
    supplierManager(user, org);
    const st = mine(db, org, id);
    if (st.status !== "draft") no("Only a draft can be deleted. A sent statement stays on record.");
    db.statements = db.statements.filter((s) => s !== st);
  });
}

const Adjust = z.object({ id: ID, desc: z.string().trim().min(2, "Say what the line is for.").max(120), amount: z.number().finite().min(-100000).max(100000).refine((n) => n !== 0, "Enter an amount.") });
/** A credit (negative, e.g. returned slates) or an extra charge (e.g. pallet charge) on a draft, £ ex VAT. */
export async function addAdjustment(input: z.input<typeof Adjust>): Promise<Result> {
  const p = Adjust.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the line.");
  const v = p.data;
  return act((db, { user, org }) => {
    supplierManager(user, org);
    const st = mine(db, org, v.id);
    if (st.status !== "draft") no("A sent statement can't be changed. Add the line to next month's.");
    if (st.adjustments.length >= 30) no("That's a lot of extra lines: make a new statement instead.");
    st.adjustments.push({ desc: v.desc, amount: Math.round(v.amount * 100) / 100 });
  });
}
export async function removeAdjustment(id: string, index: number): Promise<Result> {
  if (!ID.safeParse(id).success || !Number.isInteger(index) || index < 0) return fail("Invalid request.");
  return act((db, { user, org }) => {
    supplierManager(user, org);
    const st = mine(db, org, id);
    if (st.status !== "draft") no("A sent statement can't be changed.");
    if (!st.adjustments[index]) no("Line not found.");
    st.adjustments.splice(index, 1);
  });
}

const okMethod = (m: string) => (STATEMENT_PAY_METHODS as readonly string[]).includes(m);
export async function markStatementPaid(id: string, method: string): Promise<Result> {
  if (!ID.safeParse(id).success || !okMethod(method)) return fail("Pick how it was paid.");
  return act((db, { user, org }, now) => {
    supplierManager(user, org);
    const st = mine(db, org, id);
    if (st.status !== "sent") no("Send the statement first.");
    if (st.paidAt) no("Already marked as paid.");
    st.paidAt = now;
    st.paidVia = method;
    db.notifications.unshift({ id: nextId(db, "n"), at: now, orgId: st.rooferId, roles: ["owner"], text: `${org.name.replace(/ \(demo\)$/, "")} has received your payment for statement ${st.number}. Thank you.`, href: `/r/statements/${st.id}`, level: "info", readBy: [] });
  });
}
export async function markStatementUnpaid(id: string): Promise<Result> {
  if (!ID.safeParse(id).success) return fail("Invalid request.");
  return act((db, { user, org }) => {
    supplierManager(user, org);
    const st = mine(db, org, id);
    st.paidAt = undefined;
    st.paidVia = undefined;
  });
}
/** "Not in the bank": clears the roofer's "we've paid" so reminders start again. */
export async function rejectPaidClaim(id: string): Promise<Result> {
  if (!ID.safeParse(id).success) return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    supplierManager(user, org);
    const st = mine(db, org, id);
    if (!st.rooferSaysPaid || st.paidAt) no("Nothing to check.");
    st.rooferSaysPaid = undefined;
    db.notifications.unshift({ id: nextId(db, "n"), at: now, orgId: st.rooferId, roles: ["owner"], text: `${org.name.replace(/ \(demo\)$/, "")} can't see your payment for statement ${st.number} yet. Please check it went, or call them on ${org.phone}.`, href: `/r/statements/${st.id}`, level: "warning", readBy: [] });
  });
}
export async function chaseStatement(id: string): Promise<Result> {
  if (!ID.safeParse(id).success) return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    supplierManager(user, org);
    const st = mine(db, org, id);
    if (st.status !== "sent" || st.paidAt) no("Only an unpaid, sent statement can be chased.");
    chase(db, st, Date.parse(now));
  });
}

// ---------------- Roofing company side ----------------

/** The roofing company's owner says they've paid: the supplier is asked to check and confirm. */
export async function sayStatementPaid(id: string, method: string): Promise<Result> {
  if (!ID.safeParse(id).success || !okMethod(method)) return fail("Pick how you paid.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || user.role !== "owner") no("Only the owner handles money.");
    const st = db.statements.find((s) => s.id === id && s.rooferId === org.id && s.status === "sent") ?? no("Statement not found.");
    if (st.paidAt) no("Your supplier has already marked this paid.");
    if (st.rooferSaysPaid) no("You've already told them. They'll confirm once it's in the bank.");
    claimPaid(db, st, user.name, method, now);
  });
}

// ---------------- Payment details (both kinds of company) ----------------

const Settings = z.object({
  bankName: z.string().trim().max(80),
  sortCode: z.string().trim().max(10).refine((s) => s === "" || /^\d{2}-?\d{2}-?\d{2}$/.test(s), "Sort code is 6 digits, like 12-34-56."),
  account: z.string().trim().max(10).refine((s) => s === "" || /^\d{8}$/.test(s), "Account number is 8 digits."),
  terms: z.number().int().min(0).max(120).optional(),
});
/** Bank details printed on invoices / statements, and (suppliers) how many days roofers get to pay a statement. */
export async function savePaymentSettings(input: z.input<typeof Settings>): Promise<Result> {
  const p = Settings.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the details.");
  const v = p.data;
  return act((db, { user, org }) => {
    const ok = (org.kind === "supplier" && user.role === "manager") || (org.kind === "roofer" && user.role === "owner");
    if (!ok) no("Only the owner or manager can change payment details.");
    const o = db.orgs.find((x) => x.id === org.id)!;
    const filled = [v.bankName, v.sortCode, v.account].filter(Boolean).length;
    if (filled && filled < 3) no("Fill in all three bank details, or leave them all empty.");
    const digits = v.sortCode.replace(/\D/g, "");
    o.bank = filled ? { name: v.bankName, sortCode: `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4, 6)}`, account: v.account } : undefined;
    if (org.kind === "supplier" && v.terms !== undefined) o.terms = v.terms;
  });
}

// ---------------- Sage codes (supplier) ----------------

const SageInput = z.object({
  sales: z.string().trim().max(8),
  bank: z.string().trim().max(8),
  refs: z.record(z.string().max(40), z.string().trim().max(8)).refine((r) => Object.keys(r).length <= 500, "Too many companies."),
});
/** The codes Healeys' Sage uses: sales and bank nominal codes, and each roofing company's account reference. */
export async function saveSageSettings(input: z.input<typeof SageInput>): Promise<Result> {
  const p = SageInput.safeParse(input);
  if (!p.success) return fail("Codes are up to 8 letters or numbers.");
  const v = p.data;
  const sales = v.sales || SAGE_DEFAULTS.sales, bank = v.bank || SAGE_DEFAULTS.bank;
  if (!SAGE_NOMINAL.test(sales) || !SAGE_NOMINAL.test(bank)) return fail("Nominal codes are numbers, like 4000 or 1200.");
  if (sales === bank) return fail("Sales and bank need different nominal codes.");
  return act((db, { user, org }) => {
    supplierManager(user, org);
    const o = db.orgs.find((x) => x.id === org.id)!;
    const trading = new Map(sageCustomers(db, org.id).map((c) => [c.id, c]));
    const refs: Record<string, string> = {};
    const seen = new Map<string, string>();
    for (const [id, raw] of Object.entries(v.refs)) {
      const c = trading.get(id);
      if (!c) continue; // not one of this supplier's customers: ignore
      const ref = raw.toUpperCase();
      if (!ref) continue; // left empty: the app's suggestion is used
      if (!SAGE_REF.test(ref)) no(`${companyName(c)}: account references are up to 8 letters or numbers, like JCROOF01.`);
      if (seen.has(ref)) no(`${ref} is used for both ${seen.get(ref)} and ${companyName(c)}. Each company needs its own.`);
      seen.set(ref, companyName(c));
      refs[id] = ref;
    }
    o.sage = { sales, bank, refs };
  });
}
