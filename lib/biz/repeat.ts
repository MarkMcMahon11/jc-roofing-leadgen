// Repeat business: review requests after a job, yearly roof-check reminders, storm alerts to past customers.
// Pure (no I/O): functions mutate the db they are given and are safe to run again and again.
import type { Customer, Db, Job, Message } from "../types";
import { companyName, queueMessage } from "./common";

const DAY = 86_400_000;
export const REVIEW_LINK = "https://g.page/r/YOUR-REVIEW-LINK";
export const REVIEW_AFTER_DAYS = 3;
/** Don't ask for reviews on jobs finished long ago (e.g. imported history): only within this many days. */
export const REVIEW_WINDOW_DAYS = 21;
export const YEARLY_FROM_DAYS = 335; // ~11 months
export const YEARLY_TO_DAYS = 366; // ~12 months
export const YEARLY_REASON = "yearly reminder";
export const REVIEW_REASON = "review request";
export const STORM_REASON = "storm alert";

export const greetName = (name: string) => {
  const parts = name.trim().split(/\s+/);
  if (parts.length > 1 && /^(mr|mrs|ms|miss|dr)\.?$/i.test(parts[0])) return `${parts[0]} ${parts[parts.length - 1]}`;
  return parts[0] || "there";
};

/** How to reach a customer: text if we have a mobile/phone, else email, else nothing. */
export function contactOf(c: Customer): Pick<Message, "channel" | "to"> | null {
  if (c.phone?.trim()) return { channel: "sms", to: c.phone.trim() };
  if (c.email?.trim()) return { channel: "email", to: c.email.trim() };
  return null;
}

/** Customers of a roofer who have had at least one job finished. */
export function pastCustomers(db: Db, rooferId: string): Customer[] {
  const done = new Set(db.jobs.filter((j) => j.rooferId === rooferId && j.status === "complete").map((j) => j.customerId));
  return db.customers.filter((c) => c.rooferId === rooferId && done.has(c.id));
}

const yearlyWhat = (job: Job) => (job.type === "gutters" ? "gutter clean and check" : "roof check (and gutters cleared)");

/**
 * Daily automation. (a) review request 3 days after a job is complete; (b) yearly roof-check / gutter reminder
 * 11–12 months after completion, unless the customer opted out. Never sends the same thing twice. Returns how many
 * messages were queued.
 */
export function automateRepeat(db: Db, now: number): number {
  const iso = new Date(now).toISOString();
  const yearlySent = new Set(db.messages.filter((m) => m.reason === YEARLY_REASON && m.ref).map((m) => `${m.orgId}|${m.ref}`));
  let n = 0;
  for (const job of db.jobs) {
    if (job.status !== "complete" || !job.completedAt) continue;
    const doneAt = Date.parse(job.completedAt);
    if (Number.isNaN(doneAt)) continue;
    const age = (now - doneAt) / DAY;
    const cust = db.customers.find((c) => c.id === job.customerId && c.rooferId === job.rooferId);
    const org = db.orgs.find((o) => o.id === job.rooferId);
    if (!cust || !org) continue;
    const to = contactOf(cust);
    if (!to) continue;
    const co = companyName(org);

    if (!job.reviewRequestedAt && !cust.remindersOff && age >= REVIEW_AFTER_DAYS && age <= REVIEW_WINDOW_DAYS) {
      queueMessage(db, {
        orgId: org.id, ...to, toName: cust.name, subject: to.channel === "email" ? `How did we do? – ${co}` : undefined,
        body: `Hi ${greetName(cust.name)}, thanks for choosing ${co} for your ${job.title.toLowerCase()}. If you're happy with the work, a quick Google review would mean a lot to a local firm: ${REVIEW_LINK} – ${co}`,
        reason: REVIEW_REASON, ref: job.id,
      }, iso);
      job.reviewRequestedAt = iso;
      n++;
    }

    if (!cust.remindersOff && age >= YEARLY_FROM_DAYS && age <= YEARLY_TO_DAYS && !yearlySent.has(`${org.id}|${job.id}`)) {
      queueMessage(db, {
        orgId: org.id, ...to, toName: cust.name, subject: to.channel === "email" ? `Time for your yearly roof check – ${co}` : undefined,
        body: `Hi ${greetName(cust.name)}, it's nearly a year since we did your ${job.title.toLowerCase()} at ${job.address}. Before the winter weather, want us to book a ${yearlyWhat(job)}? Reply YES or call ${org.phone}. Reply STOP for no more reminders. – ${co}`,
        reason: YEARLY_REASON, ref: job.id,
      }, iso);
      yearlySent.add(`${org.id}|${job.id}`);
      n++;
    }
  }
  return n;
}

export const STORM_REPEAT_DAYS = 2;

/**
 * Queue a storm alert to every past customer of the roofer in the chosen towns ("all" = everywhere), except those
 * who opted out, have no contact details, or already got a storm alert in the last 2 days. Returns counts.
 */
export function stormAlert(db: Db, rooferId: string, towns: string[] | "all", body: string, now: number): { sent: number; skipped: number } {
  const org = db.orgs.find((o) => o.id === rooferId);
  if (!org) return { sent: 0, skipped: 0 };
  const iso = new Date(now).toISOString();
  const want = towns === "all" ? null : new Set(towns.map((t) => t.trim().toLowerCase()));
  const recent = new Set(db.messages.filter((m) => m.orgId === rooferId && m.reason === STORM_REASON && now - Date.parse(m.at) < STORM_REPEAT_DAYS * DAY).map((m) => m.ref));
  let sent = 0, skipped = 0;
  for (const c of pastCustomers(db, rooferId)) {
    if (want && !want.has(c.town.trim().toLowerCase())) continue;
    const to = contactOf(c);
    if (c.remindersOff || !to || recent.has(c.id)) { skipped++; continue; }
    queueMessage(db, { orgId: rooferId, ...to, toName: c.name, subject: to.channel === "email" ? `Storm warning – ${companyName(org)}` : undefined, body: `Hi ${greetName(c.name)}, ${body.trim()} – ${companyName(org)}`, reason: STORM_REASON, ref: c.id }, iso);
    sent++;
  }
  return { sent, skipped };
}

export type CustomerRow = { customer: Customer; jobs: Job[]; lastJob?: Job; totalSpent: number; reviewRequestedAt?: string };
/** Customers with their job history, newest activity first. */
export function customerRows(db: Db, rooferId: string): CustomerRow[] {
  const byCust = new Map<string, Job[]>();
  for (const j of db.jobs) if (j.rooferId === rooferId) byCust.set(j.customerId, [...(byCust.get(j.customerId) ?? []), j]);
  const key = (j: Job) => j.completedAt ?? j.startDate ?? j.createdAt;
  return db.customers.filter((c) => c.rooferId === rooferId).map((customer) => {
    const jobs = (byCust.get(customer.id) ?? []).filter((j) => j.status !== "cancelled").sort((a, b) => key(b).localeCompare(key(a)));
    const done = jobs.filter((j) => j.status === "complete");
    return {
      customer, jobs, lastJob: jobs[0],
      totalSpent: done.reduce((s, j) => s + (j.quoteValue || 0), 0),
      reviewRequestedAt: done.map((j) => j.reviewRequestedAt).filter(Boolean).sort().pop(),
    };
  }).sort((a, b) => (b.lastJob ? key(b.lastJob) : b.customer.createdAt).localeCompare(a.lastJob ? key(a.lastJob) : a.customer.createdAt));
}
