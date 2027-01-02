"use server";
// CIS for the roofing company owner: materials a subcontractor supplied, statements to subcontractors, the month's
// return marked filed and paid (the filing itself happens on HMRC's site or in payroll software), the employer reference.
import { z } from "zod";
import { act, fail, no, type Result } from "../act";
import { deliverSoon } from "../deliver";
import { gbpExact as gbp } from "../format";
import type { CisMonth, Db, Org } from "../types";
import { companyName, queueMessage } from "./common";
import { cisMonth, cisPeriod } from "./money";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function record(db: Db, orgId: string, month: string): CisMonth {
  db.cisMonths ??= [];
  let r = db.cisMonths.find((c) => c.orgId === orgId && c.month === month);
  if (!r) { r = { orgId, month, materials: [], sent: [] }; db.cisMonths.push(r); }
  return r;
}
const ownerOnly = (org: Org, role: string) => { if (org.kind !== "roofer" || role !== "owner") no("Only the company owner can do CIS."); };

/** Materials the subcontractor bought for the work this month (£, before VAT). No CIS is taken off these. */
export async function setCisMaterials(month: string, workerId: string, amount: number): Promise<Result> {
  if (typeof month !== "string" || !MONTH.test(month) || typeof workerId !== "string" || typeof amount !== "number" || !Number.isFinite(amount) || amount < 0 || amount > 250000) return fail("Enter an amount between £0 and £250,000.");
  return act((db, { user, org }) => {
    ownerOnly(org, user.role);
    const w = db.workers.find((x) => x.id === workerId && x.rooferId === org.id && x.kind === "subcontractor") ?? no("Subcontractor not found.");
    const r = record(db, org.id, month);
    if (r.filedAt) no("This month's return is marked as filed. Undo that first if the figures need to change.");
    r.materials = r.materials.filter((m) => m.workerId !== w.id);
    const pence = Math.round(amount * 100) / 100;
    if (pence > 0) r.materials.push({ workerId: w.id, amount: pence });
    r.sent = r.sent.filter((s) => s.workerId !== w.id); // the figures changed: their statement needs sending again
  });
}

/** Text each subcontractor (or one) their payment and deduction statement for the month. */
export async function sendCisStatements(month: string, workerId?: string): Promise<Result> {
  if (typeof month !== "string" || !MONTH.test(month) || (workerId !== undefined && typeof workerId !== "string")) return fail("Invalid request.");
  let sent = 0;
  const r = await act((db, { user, org }, now) => {
    ownerOnly(org, user.role);
    sent = 0;
    const { rows, period } = cisMonth(db, org.id, month);
    const to = rows.filter((x) => !workerId || x.worker.id === workerId);
    if (!to.length) no("No subcontractors were paid in this tax month.");
    if (!org.cisRef) no("Add your employer (PAYE) reference first: it goes on every statement.");
    const rec = record(db, org.id, month);
    for (const x of to) {
      if (!x.worker.phone) continue;
      const body = `${companyName(org)} CIS statement, tax month to ${period.to} (employer ref ${org.cisRef}). ${x.worker.name}${x.worker.cis?.utr ? `, UTR ${x.worker.cis.utr}` : ""}. Gross paid ${gbp(x.total)} (materials ${gbp(x.materials)}). CIS deducted ${gbp(x.deduction)} at ${x.rate * 100}%${x.rate === 0.3 && x.worker.cis?.verification ? `, verification ${x.worker.cis.verification}` : ""}. Net paid ${gbp(x.net)}. Keep this for your tax return.`;
      queueMessage(db, { orgId: org.id, channel: "sms", to: x.worker.phone, toName: x.worker.name, body, reason: `CIS statement ${month}`, ref: x.worker.id }, now);
      rec.sent = [...rec.sent.filter((s) => s.workerId !== x.worker.id), { workerId: x.worker.id, at: now }];
      sent++;
    }
    if (!sent) no("None of these subcontractors has a mobile number: print their statements instead.");
  });
  if (!r.ok) return r;
  deliverSoon();
  return { ok: true, id: String(sent) };
}

/** The owner filed the return / paid HMRC (outside the app) — or undoes that. Stops the reminders. */
export async function markCisReturn(month: string, what: "filed" | "paid" | "undo"): Promise<Result> {
  if (typeof month !== "string" || !MONTH.test(month) || !["filed", "paid", "undo"].includes(what)) return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    ownerOnly(org, user.role);
    if (what !== "undo" && now.slice(0, 10) <= cisPeriod(month).to) no("The tax month hasn't ended yet.");
    const r = record(db, org.id, month);
    if (what === "filed") { r.filedAt = now; r.filedBy = user.id; }
    else if (what === "paid") { if (!r.filedAt) no("Mark the return as filed first."); r.paidAt = now; r.paidBy = user.id; }
    else { delete r.filedAt; delete r.filedBy; delete r.paidAt; delete r.paidBy; }
  });
}

const Ref = z.string().trim().toUpperCase().regex(/^\d{3}\/[A-Z0-9]{1,10}$/, "An employer reference looks like 123/AB45678");
export async function setCisRef(ref: string): Promise<Result> {
  const p = Ref.safeParse(ref);
  if (!p.success) return fail(p.error.issues[0].message);
  return act((db, { user, org }) => {
    ownerOnly(org, user.role);
    const o = db.orgs.find((x) => x.id === org.id)!;
    o.cisRef = p.data;
  });
}
