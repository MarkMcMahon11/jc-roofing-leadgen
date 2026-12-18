// Sage export for a supplier's books: each month's trade statements (as sales invoices) and the payments received for
// them (as payments on account), laid out for Sage 50 Accounts' audit-trail import. Plus a customer list, so each
// roofing company has an account in Sage with the same reference. Pure functions over the Db (no I/O).
//
// This is a file the supplier imports, not a live link: Sage 50 runs on the office PC and has no web connection to
// post into. See docs/trade-statements.md ("Into Sage").
import type { Db, Org, Statement } from "../types";
import { companyName } from "./common";
import { csv, ukDate } from "./money";
import { periodLabel, periodOf, statementNet, statementTotal, statementVat } from "./statements";

/** Sage 50's own default nominal codes: 4000 Sales, 1200 Bank current account. */
export const SAGE_DEFAULTS = { sales: "4000", bank: "1200" } as const;
/** Sage 50 customer account reference: up to 8 capital letters / numbers (a few joining marks allowed after the first). */
export const SAGE_REF = /^[A-Z0-9][A-Z0-9\-_./&]{0,7}$/;
export const SAGE_NOMINAL = /^\d{4,8}$/;
/** Column headings of Sage 50's audit-trail transactions import (the first ten; the rest are optional). */
export const SAGE_AUDIT_HEAD = ["Type", "Account Reference", "Nominal A/C Ref", "Department Code", "Date", "Reference", "Details", "Net Amount", "Tax Code", "Tax Amount"];
export const SAGE_CUSTOMER_HEAD = ["Account Reference", "Account Name", "Street1", "Street2", "Town", "County", "Post Code", "Contact Name", "Telephone"];

export const sageCodes = (sup: Pick<Org, "sage">) => ({ sales: sup.sage?.sales || SAGE_DEFAULTS.sales, bank: sup.sage?.bank || SAGE_DEFAULTS.bank });

/** A first guess at an account reference from the company name: "Cairn Campbell" → "CAIRNCAM". */
export function suggestRef(name: string): string {
  const s = name.replace(/ \(demo\)$/, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return (s || "CUSTOMER").slice(0, 8);
}

/** Roofing companies that trade with this supplier (anyone with an order or a statement), A to Z. */
export function sageCustomers(db: Db, supplierId: string): Org[] {
  const ids = new Set<string>();
  for (const o of db.orders) if (o.supplierId === supplierId) ids.add(o.rooferId);
  for (const s of db.statements) if (s.supplierId === supplierId) ids.add(s.rooferId);
  return db.orgs.filter((o) => o.kind === "roofer" && ids.has(o.id)).sort((a, b) => companyName(a).localeCompare(companyName(b)));
}

/**
 * Each roofing company's Sage account reference: the one the supplier saved, else a guess from its name that doesn't
 * clash with any other (CAIRNCAM, then CAIRNCA2, CAIRNCA3…). `saved` says which are the supplier's own.
 */
export function sageRefs(db: Db, sup: Org): Map<string, { ref: string; saved: boolean }> {
  const saved = sup.sage?.refs ?? {};
  const customers = sageCustomers(db, sup.id);
  const out = new Map<string, { ref: string; saved: boolean }>();
  const used = new Set<string>();
  for (const c of customers) if (saved[c.id]) { out.set(c.id, { ref: saved[c.id], saved: true }); used.add(saved[c.id]); }
  for (const c of customers) {
    if (out.has(c.id)) continue;
    const base = suggestRef(c.name);
    let ref = base;
    for (let n = 2; used.has(ref); n++) ref = base.slice(0, 8 - String(n).length) + n;
    used.add(ref);
    out.set(c.id, { ref, saved: false });
  }
  return out;
}

/** What goes into Sage for one month: statements sent that month, and statements paid that month. */
export function sageMonth(db: Db, supplierId: string, period: string) {
  const mine = db.statements.filter((s) => s.supplierId === supplierId && s.status === "sent");
  const byDate = (k: "issuedAt" | "paidAt") => (a: Statement, b: Statement) => (a[k] ?? "").localeCompare(b[k] ?? "") || a.number.localeCompare(b.number);
  const invoices = mine.filter((s) => s.issuedAt && periodOf(s.issuedAt) === period && statementNet(s) !== 0).sort(byDate("issuedAt"));
  const payments = mine.filter((s) => s.paidAt && periodOf(s.paidAt) === period && statementTotal(s) > 0).sort(byDate("paidAt"));
  const sum = (xs: Statement[], f: (s: Statement) => number) => Math.round(xs.reduce((t, s) => t + f(s), 0) * 100) / 100;
  return {
    invoices, payments,
    net: sum(invoices, statementNet), vat: sum(invoices, statementVat), gross: sum(invoices, statementTotal),
    paid: sum(payments, statementTotal),
  };
}

const money = (n: number) => Math.abs(n).toFixed(2);

/**
 * Sage 50 audit-trail import for one month. One line per statement sent (SI, sales invoice; SC if credits make it
 * negative) for the whole statement, so Sage's balance for each roofer matches the app to the penny; and one line per
 * payment (SA, payment on account, into the bank) to allocate against that statement in Sage.
 */
export function sageAuditCsv(db: Db, sup: Org, period: string): string {
  const { sales, bank } = sageCodes(sup);
  const refs = sageRefs(db, sup);
  const ref = (rooferId: string) => refs.get(rooferId)?.ref ?? suggestRef(db.orgs.find((o) => o.id === rooferId)?.name ?? "");
  const { invoices, payments } = sageMonth(db, sup.id, period);
  const rows: (string | number)[][] = [SAGE_AUDIT_HEAD];
  for (const s of invoices) {
    const net = statementNet(s);
    rows.push([net < 0 ? "SC" : "SI", ref(s.rooferId), sales, "", ukDate(s.issuedAt!), s.number, `Trade statement ${periodLabel(s.period)}`, money(net), "T1", money(statementVat(s))]);
  }
  for (const s of payments) {
    rows.push(["SA", ref(s.rooferId), bank, "", ukDate(s.paidAt!), s.number, `Payment for ${s.number}${s.paidVia ? ` by ${s.paidVia}` : ""}`.slice(0, 60), money(statementTotal(s)), "T9", "0.00"]);
  }
  return csv(rows);
}

/** Sage 50 customer records import: every roofing company that trades with the supplier, with its account reference. */
export function sageCustomersCsv(db: Db, sup: Org): string {
  const refs = sageRefs(db, sup);
  const rows: (string | number)[][] = [SAGE_CUSTOMER_HEAD];
  for (const c of sageCustomers(db, sup.id)) {
    const owner = db.users.find((u) => u.orgId === c.id && u.role === "owner");
    rows.push([refs.get(c.id)!.ref, companyName(c).slice(0, 60), "", "", c.town, "", "", owner?.name ?? "", c.phone]);
  }
  return csv(rows);
}
