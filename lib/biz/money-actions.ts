"use server";
import { z } from "zod";
import { act, fail, no, nextId, type Result } from "../act";
import { canManage } from "./common";
import { PAY_METHODS, chaseNow, invoiceTotal, raiseInvoice as raise, resendInvoice as resend } from "./money";
import type { Db, Org, User } from "../types";

const Raise = z.object({
  jobId: z.string().min(1).max(40),
  kind: z.enum(["deposit", "stage", "final"]),
  pct: z.number().min(1).max(100).optional(),
  vat: z.enum(["standard", "reverse_charge", "none"]),
  dueDays: z.number().int().min(0).max(90).optional(),
  desc: z.string().trim().max(160).optional(),
});

const ID = z.string().min(1).max(40);

function manager(user: User, org: Org) {
  if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can handle invoices.");
}
const mineInvoice = (db: Db, org: Org, id: string) => db.invoices.find((i) => i.id === id && i.rooferId === org.id) ?? no("Invoice not found.");

export async function raiseInvoice(input: z.input<typeof Raise>): Promise<Result> {
  const p = Raise.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the invoice details.");
  const v = p.data;
  return act((db, { user, org }, now) => {
    manager(user, org);
    const job = db.jobs.find((j) => j.id === v.jobId && j.rooferId === org.id) ?? no("Job not found.");
    if (job.status === "cancelled") no("This job is cancelled.");
    if (!(job.quoteValue > 0)) no("Set a quote on the job first.");
    try {
      return raise(db, job, v, nextId(db, "i"), now).id;
    } catch (e) {
      return no(e instanceof Error ? e.message : "Couldn't raise the invoice.");
    }
  });
}

export async function markInvoicePaid(invoiceId: string, method: string): Promise<Result> {
  if (!ID.safeParse(invoiceId).success || !(PAY_METHODS as readonly string[]).includes(method)) return fail("Pick how it was paid.");
  return act((db, { user, org }, now) => {
    manager(user, org);
    const inv = mineInvoice(db, org, invoiceId);
    if (inv.paidAt) no("Already marked as paid.");
    inv.paidAt = now;
    inv.paidVia = method;
  });
}

export async function markInvoiceUnpaid(invoiceId: string): Promise<Result> {
  if (!ID.safeParse(invoiceId).success) return fail("Invalid request.");
  return act((db, { user, org }) => {
    manager(user, org);
    const inv = mineInvoice(db, org, invoiceId);
    inv.paidAt = undefined;
    inv.paidVia = undefined;
  });
}

export async function resendInvoice(invoiceId: string): Promise<Result> {
  if (!ID.safeParse(invoiceId).success) return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    manager(user, org);
    const inv = mineInvoice(db, org, invoiceId);
    if (!resend(db, inv, Date.parse(now)).length) no("The customer has no phone or email on file.");
  });
}

export async function chaseInvoice(invoiceId: string): Promise<Result> {
  if (!ID.safeParse(invoiceId).success) return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    manager(user, org);
    const inv = mineInvoice(db, org, invoiceId);
    if (inv.paidAt) no("This invoice is already paid.");
    if (!(invoiceTotal(inv) > 0)) no("Nothing to chase.");
    if (!chaseNow(db, inv, Date.parse(now)).length) no("The customer has no phone or email on file.");
  });
}
