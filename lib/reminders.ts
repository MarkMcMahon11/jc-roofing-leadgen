// What a person must act on right now — shown as a pop-up when they open the app, so nothing waits on someone forgetting.
import type { Db, Org, User } from "./types";
import { supplierAlerts } from "./biz/supplier-alerts";
import { safetyAlerts } from "./biz/safety";
import { fleetAlerts } from "./biz/fleet";
import { outsideAlerts } from "./biz/outside";
import { moneyAlerts } from "./biz/money";
import { workDays } from "./biz/weatherwatch";
import { ymd } from "./format";
import { siteAlerts } from "./biz/sitematerials";
import { awaitingAnswer, jobTypeLabel } from "./biz/marketplace";

export type Reminder = { key: string; text: string; href: string; level: "action" | "warning" };

export function remindersFor(db: Db, user: User, org: Org, now: number): Reminder[] {
  const out: Reminder[] = [];
  if (org.kind === "supplier") {
    for (const a of supplierAlerts(db, org.id, now)) {
      if (a.level === "info" || (a.roles && !a.roles.includes(user.role))) continue;
      out.push({ key: `${a.href}|${a.text.replace(/\d+/g, "#")}`, text: a.text, href: a.href, level: a.level });
    }
    return out;
  }
  if (org.kind !== "roofer") return out;
  const mine = db.orders.filter((o) => o.rooferId === org.id);
  // Approvals and check-ins: everyone at the roofer
  for (const o of mine) {
    if (o.lines.some((l) => l.sub?.status === "proposed")) out.push({ key: `sub|${o.id}`, text: `Approve or decline the substitute ${db.orgs.find((x) => x.id === o.supplierId)?.short ?? "the supplier"} offered on ${o.id} (${o.jobRef}) — they can't send it until you answer`, href: `/r/orders/${o.id}`, level: "warning" });
    if ((o.status === "delivered" || o.status === "collected") && !o.receipt) out.push({ key: `chk|${o.id}`, text: `Check in ${o.id} (${o.jobRef}) — confirm everything arrived, or report a problem`, href: `/r/orders/${o.id}`, level: "action" });
    if (o.channel !== "app" && o.status === "submitted") out.push({ key: `phone|${o.id}`, text: `Check ${o.id}: the supplier logged it from a phone call — make sure it's right`, href: `/r/orders/${o.id}`, level: "action" });
  }
  // Crew with their own account: sign RAMS for jobs they're on today
  if (user.workerId) {
    const today = ymd(now);
    for (const j of db.jobs.filter((x) => x.rooferId === org.id && x.crewIds.includes(user.workerId!) && (x.status === "booked" || x.status === "in_progress"))) {
      if (workDays(j).includes(today) && !j.rams?.signed.some((s) => s.workerId === user.workerId)) out.push({ key: `rams|${j.id}`, text: `Sign the RAMS for ${j.ref} ${j.title} before you start today`, href: `/r/jobs/${j.id}`, level: "warning" });
    }
  }
  // Homeowners' enquiries waiting for an answer (owner / office)
  if (user.role === "owner" || user.role === "office") {
    for (const r of db.serviceRequests.filter((x) => awaitingAnswer(x, now) && x.offers.some((o) => o.rooferId === org.id && o.status === "sent"))) {
      out.push({ key: `enq|${r.id}`, text: `${r.kind === "emergency" ? "Emergency" : "New enquiry"} from a homeowner in ${r.town}: ${jobTypeLabel(r.jobType).toLowerCase()} — ${r.kind === "emergency" ? "accept or decline" : "send a quote or decline"}`, href: "/r/enquiries", level: r.kind === "emergency" ? "warning" : "action" });
    }
  }
  // Sites running low on materials: owner / office approve the ready-made order; crew on that job can ask the office
  const sites = siteAlerts(db, org, now);
  for (const a of sites) {
    if (user.role === "owner" || user.role === "office") out.push({ key: `site|${a.jobId}|${a.skus}`, text: a.text, href: a.href, level: a.level });
    else if (user.workerId && a.crewIds.includes(user.workerId)) out.push({ key: `site|${a.jobId}|${a.skus}`, text: a.text.replace("— the order is ready, approve delivery", "— ask the office to approve the delivery"), href: a.href, level: a.level });
  }
  // Owner / office: money and site safety that's overdue or due now
  if (user.role === "owner" || user.role === "office") {
    if (user.role === "owner") for (const a of moneyAlerts(db, org.id, now)) if (a.level !== "info") out.push({ key: `money|${a.href}|${a.text.replace(/[\d£,.]+/g, "#")}`, text: a.text, href: a.href, level: a.level === "warning" ? "warning" : "action" });
    for (const a of safetyAlerts(db, org.id, now)) if (a.level === "warning" && (user.role === "owner" || !/^\/r\/(team|hire)/.test(a.href))) out.push({ key: `safety|${a.href}|${a.text.replace(/\d+/g, "#")}`, text: a.text, href: a.href, level: "warning" });
    // Vans: MOT / tax / insurance / service, fines to name, drivers' licences
    for (const a of fleetAlerts(db, org.id, now)) if (a.level !== "info") out.push({ key: `fleet|${a.href}|${a.text.replace(/\d+/g, "#")}`, text: a.text, href: a.href, level: a.level });
    // Orders to suppliers who aren't on the network: turned down, no answer, or due and not confirmed
    for (const a of outsideAlerts(db, org.id, now)) out.push({ key: `outside|${a.text.slice(0, 12)}|${a.level}`, text: a.text, href: a.href, level: a.level });
  }
  return out;
}

/** Keys someone at this company ticked off today: those items are gone from everyone's list there until tomorrow. */
export function tickedToday(db: Db, orgId: string, now: number) {
  const day = ymd(now);
  return new Set((db.reminderTicks ?? []).filter((t) => t.orgId === orgId && t.day === day).map((t) => t.key));
}

/** What's still waiting on this person: live from the data (a finished task drops off by itself), minus anything a teammate ticked off today. */
export function openReminders(db: Db, user: User, org: Org, now: number): Reminder[] {
  const ticked = tickedToday(db, org.id, now);
  return remindersFor(db, user, org, now).filter((r) => !ticked.has(r.key));
}

/**
 * Tick one item off for the whole company (the ✓ in the pop-up). Only items actually on this person's list can be
 * ticked; ticks from earlier days are cleared out. Returns false when it's already gone (done or ticked by someone else).
 */
export function tickReminderIn(db: Db, user: User, org: Org, key: string, now: number) {
  const day = ymd(now);
  db.reminderTicks = (db.reminderTicks ?? []).filter((t) => t.day === day);
  if (!openReminders(db, user, org, now).some((r) => r.key === key)) return false;
  db.reminderTicks.push({ orgId: org.id, key, day, by: user.id, at: new Date(now).toISOString() });
  return true;
}

/** For the page shell: reminders as of this request. */
export function remindersNow(db: Db, user: User, org: Org) {
  return openReminders(db, user, org, Date.now());
}
