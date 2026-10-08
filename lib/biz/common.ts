// Shared helpers for the roofing company back office (pure: no I/O).
import type { Db, Job, Message, Org } from "../types";
import { effectiveLines } from "../engine";

export const JOB_STATUS_LABEL: Record<Job["status"], string> = { quoted: "Quoted", booked: "Booked", in_progress: "On site", complete: "Complete", cancelled: "Cancelled" };
export const JOB_TYPE_LABEL: Record<Job["type"], string> = { reslate: "Re-slate", retile: "Re-tile", repair: "Repair", flat: "Flat roof (GRP)", gutters: "Gutters & fascias", chimney: "Chimney", leadwork: "Leadwork", insurance: "Insurance / storm" };

export const customerOf = (db: Db, job: Job) => db.customers.find((c) => c.id === job.customerId);
export const workerName = (db: Db, id: string) => db.workers.find((w) => w.id === id)?.name ?? "—";
export const jobsOf = (db: Db, rooferId: string) => db.jobs.filter((j) => j.rooferId === rooferId);
export const ordersForJob = (db: Db, job: Job) => db.orders.filter((o) => o.jobId === job.id && o.rooferId === job.rooferId);

/** £ of materials ordered for a job (what actually left the yard, or what's ordered if not yet out), at trade price. */
export function materialsCost(db: Db, job: Job): number {
  return ordersForJob(db, job).filter((o) => o.status !== "cancelled").reduce((s, o) => s + o.lines.flatMap(effectiveLines).reduce((t, e) => {
    const p = db.products.find((x) => x.supplierId === o.supplierId && x.sku === e.sku);
    return t + (p ? p.price * e.qty : 0);
  }, 0), 0);
}

/** Queue an automated message (sent for real once an SMS / email / WhatsApp provider is connected). Mutates db. */
export function queueMessage(db: Db, m: Omit<Message, "id" | "at" | "status">, now = new Date().toISOString()): Message {
  // Never send the same thing to the same person twice within 10 minutes (stops repeat button presses spamming customers).
  const dupe = db.messages.find((x) => x.orgId === m.orgId && x.to === m.to && x.toName === m.toName && x.body === m.body && Date.parse(now) - Date.parse(x.at) < 10 * 60_000);
  if (dupe) return dupe;
  const msg: Message = { ...m, id: `msg${(++db.counters.id).toString(36)}`, at: now, status: "queued" };
  db.messages.unshift(msg);
  // Keep the newest 1,000 per company, but never drop a message that hasn't been sent yet.
  const mine = db.messages.filter((x) => x.orgId === m.orgId);
  if (mine.length > 1000) {
    const drop = new Set(mine.slice(1000).filter((x) => x.status !== "queued").map((x) => x.id));
    db.messages = db.messages.filter((x) => !drop.has(x.id));
  }
  return msg;
}

export const canManage = (role: string) => role === "owner" || role === "office";
export const companyName = (org: Org) => org.name.replace(/ \(demo\)$/, "");
