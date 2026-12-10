// Shared helpers for the roofing company back office (pure: no I/O).
import type { Db, Job, Message, Org } from "../types";
import { effectiveLines } from "../engine";

export const JOB_STATUS_LABEL: Record<Job["status"], string> = { quoted: "Quoted", booked: "Booked", in_progress: "On site", complete: "Complete", cancelled: "Cancelled" };
export const JOB_TYPE_LABEL: Record<Job["type"], string> = { reslate: "Re-slate", retile: "Re-tile", repair: "Repair", flat: "Flat roof (GRP)", gutters: "Gutters & fascias", chimney: "Chimney", leadwork: "Leadwork", insurance: "Insurance / storm", solar: "Solar panels", other: "Other roof work" };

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
/** Money (job values, quotes, profit, invoices, prices, sales) is for the company owner only — roofer owner, supplier manager — and the system owner. */
export const seesMoney = (role: string) => role === "owner" || role === "manager" || role === "platform";
export const companyName = (org: Org) => org.name.replace(/ \(demo\)$/, "");

/**
 * Record a delivery step on the job it's for (job history), and tell the job's crew: WhatsApp to each, plus an
 * in-app notice for any crew member with their own account. Mutates db. Safe to call for orders with no job.
 */
export function recordJobDelivery(db: Db, o: { id: string; jobId?: string; rooferId: string }, text: string, by: string, now: string, tellCrew: boolean, href = `/r/orders/${o.id}`) {
  const job = o.jobId ? db.jobs.find((j) => j.id === o.jobId && j.rooferId === o.rooferId) : undefined;
  if (!job) return;
  job.log = [...(job.log ?? []), { at: now, by, text: `${o.id}: ${text}`, ref: o.id }].slice(-200);
  if (!tellCrew) return;
  const msg = `${job.ref} ${job.title} (${job.address}) — materials ${o.id}: ${text}`;
  for (const wid of job.crewIds) {
    const w = db.workers.find((x) => x.id === wid);
    if (w?.phone) queueMessage(db, { orgId: job.rooferId, channel: "whatsapp", to: w.phone, toName: w.name, body: msg, reason: "job delivery", ref: o.id }, now);
    const account = db.users.find((u) => u.orgId === job.rooferId && u.workerId === wid);
    if (account) db.notifications.unshift({ id: `jd_${o.id}_${wid}_${Date.parse(now)}`, at: now, orgId: job.rooferId, userId: account.id, text: msg, href, level: "info", readBy: [] });
  }
}
