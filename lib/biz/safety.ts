import { hireDays as chargedDays } from "./profit";
// Site safety & legal paperwork, team cards / insurance and plant hire (pure: no I/O, safe for tests).
// Scotland / UK rules covered: weekly scaffold inspection (Work at Height Regs), RAMS read and signed by the crew,
// SEPA duty of care (waste transfer note for every skip), road permits for skips on the street, asbestos checks on
// pre-2000 buildings, CSCS / IPAF / PASMA card expiry, subcontractor public liability insurance.
import type { Db, Hire, Job, Notification, Worker } from "../types";
import { HAZARDS, RAMS_METHOD } from "../seed-biz";
import { ymd } from "../format";
import { queueMessage } from "./common";

export const DAY = 86_400_000;
export const INSPECT_EVERY = 7; // days between legal scaffold inspections
export const CARD_WARN_DAYS = 30;
export const INSURANCE_WARN_DAYS = 14;

const noon = (d: string) => Date.parse(`${d}T12:00:00Z`);
/** Whole calendar days from a to b (both YYYY-MM-DD). */
export const daysBetween = (a: string, b: string) => Math.round((noon(b) - noon(a)) / DAY);
export const isYmd = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(noon(s));

export const OPEN_JOB: Job["status"][] = ["booked", "in_progress"];
export const isOpen = (j: Job) => OPEN_JOB.includes(j.status);

// ---------------- RAMS ----------------
export function ramsOf(job: Job) {
  return {
    hazards: job.rams?.hazards?.length ? job.rams.hazards : HAZARDS[job.type],
    method: job.rams?.method || RAMS_METHOD[job.type],
    signed: job.rams?.signed ?? [],
  };
}
/** Crew on the job who haven't signed the RAMS yet. */
export const ramsUnsigned = (job: Job) => job.crewIds.filter((w) => !(job.rams?.signed ?? []).some((s) => s.workerId === w));

// ---------------- Scaffold ----------------
export type ScaffoldState = { active: boolean; last: string; nextDue: string; daysSince: number; due: boolean; overdue: boolean; dueTomorrow: boolean };
/** Weekly inspection: due once 7 days have passed since the last one (or since it went up). */
export function scaffoldState(job: Job, now: number): ScaffoldState | null {
  const s = job.scaffold;
  if (!s) return null;
  const today = ymd(now);
  const last = s.lastInspection ?? s.erectedAt; // put-up date counts as the hand-over inspection
  const nextDue = ymd(noon(last) + INSPECT_EVERY * DAY);
  const active = !s.struckAt && s.erectedAt <= today && job.status !== "cancelled";
  const daysSince = daysBetween(last, today);
  return { active, last, nextDue, daysSince, due: active && nextDue <= today, overdue: active && nextDue < today, dueTomorrow: active && nextDue === ymd(now + DAY) };
}

// ---------------- Skip, waste, permit, asbestos ----------------
/** SEPA duty of care: every skip of waste needs a waste transfer note. Flagged once the skip has gone or the job is done. */
export const wtnMissing = (job: Job) => !!job.skip && !job.skip.wtnRef && (job.status === "complete" || !!job.skip.collectedAt);
export const permitMissing = (job: Job) => !!job.skip?.permitNeeded && !job.skip.permitRef && job.status !== "complete" && job.status !== "cancelled";
export function asbestosProblem(db: Db, job: Job): string | null {
  const c = db.customers.find((x) => x.id === job.customerId);
  if (job.asbestos === "found") return "Asbestos found — licensed removal needed before work";
  if (c?.builtBefore2000 && job.asbestos !== "survey_clear") return job.asbestos === "survey_booked" ? "Asbestos check needed before work (survey booked, not cleared yet)" : "Asbestos check needed before work";
  return null;
}
export const ASBESTOS_LABEL: Record<NonNullable<Job["asbestos"]>, string> = { not_needed: "Not needed", survey_booked: "Survey booked", survey_clear: "Survey clear", found: "Asbestos found" };

// ---------------- Cards & insurance ----------------
export type Expiry = { state: "expired" | "soon" | "ok"; days: number };
export function expiry(expires: string, now: number, warnDays = CARD_WARN_DAYS): Expiry {
  const days = daysBetween(ymd(now), expires);
  return { days, state: days < 0 ? "expired" : days <= warnDays ? "soon" : "ok" };
}
export const expiryText = (e: Expiry) => (e.days < 0 ? `expired ${-e.days} day${e.days === -1 ? "" : "s"} ago` : e.days === 0 ? "expires today" : `expires in ${e.days} day${e.days === 1 ? "" : "s"}`);

export function cardAlerts(db: Db, rooferId: string, now: number) {
  return db.workers.filter((w) => w.rooferId === rooferId && w.active).flatMap((w) => w.cards.map((c) => ({ worker: w, card: c, e: expiry(c.expires, now) })).filter((x) => x.e.state !== "ok")).sort((a, b) => a.e.days - b.e.days);
}
export function insuranceAlerts(db: Db, rooferId: string, now: number, warnDays = CARD_WARN_DAYS) {
  return db.workers.filter((w): w is Worker & { insuranceExpires: string } => w.rooferId === rooferId && w.active && w.kind === "subcontractor" && !!w.insuranceExpires)
    .map((w) => ({ worker: w, e: expiry(w.insuranceExpires, now, warnDays) })).filter((x) => x.e.state !== "ok").sort((a, b) => a.e.days - b.e.days);
}

// ---------------- Plant hire ----------------
/** Days charged so far (on-hire day counts as one; off-hire day not charged). */
export function hireDays(h: Hire, now: number) {
  return chargedDays(h.onHire, h.offHire, now); // one rule everywhere (see lib/biz/profit.ts)
}
export const hireCost = (h: Hire, now: number) => hireDays(h, now) * h.dailyRate;
/** Still on hire although its job is finished or cancelled. */
export function hireIdle(db: Db, h: Hire, now: number): { days: number; perDay: number; wasted: number } | null {
  if (h.offHire || !h.jobId) return null;
  const job = db.jobs.find((j) => j.id === h.jobId);
  if (!job || (job.status !== "complete" && job.status !== "cancelled")) return null;
  const finished = job.completedAt ? ymd(Date.parse(job.completedAt)) : ymd(now);
  const days = Math.max(0, daysBetween(finished, ymd(now)));
  return { days, perDay: h.dailyRate, wasted: days * h.dailyRate };
}

// ---------------- Dashboard alerts ----------------
export type SafetyAlert = { text: string; href: string; level: Notification["level"] };
export function safetyAlerts(db: Db, rooferId: string, now: number): SafetyAlert[] {
  const out: SafetyAlert[] = [];
  const jobs = db.jobs.filter((j) => j.rooferId === rooferId);
  for (const j of jobs) {
    const href = `/r/jobs/${j.id}`;
    if (isOpen(j)) {
      const un = ramsUnsigned(j);
      if (un.length) out.push({ text: `${j.ref}: RAMS not signed by ${un.length} crew`, href, level: j.status === "in_progress" ? "warning" : "action" });
      const a = asbestosProblem(db, j);
      if (a) out.push({ text: `${j.ref}: ${a}`, href, level: "warning" });
      if (permitMissing(j)) out.push({ text: `${j.ref}: road permit needed for the skip`, href, level: "action" });
    }
    const s = scaffoldState(j, now);
    if (s?.overdue) out.push({ text: `${j.ref}: scaffold inspection overdue (last ${s.daysSince} days ago)`, href, level: "warning" });
    else if (s?.due) out.push({ text: `${j.ref}: scaffold inspection due today`, href, level: "action" });
    else if (s?.dueTomorrow) out.push({ text: `${j.ref}: scaffold inspection due tomorrow`, href, level: "info" });
    if (wtnMissing(j)) out.push({ text: `${j.ref}: waste transfer note missing (SEPA)`, href, level: "action" });
  }
  for (const { worker, card, e } of cardAlerts(db, rooferId, now)) out.push({ text: `${worker.name}: ${card.type} card ${expiryText(e)}`, href: "/r/team", level: e.state === "expired" ? "warning" : "action" });
  for (const { worker, e } of insuranceAlerts(db, rooferId, now)) out.push({ text: `${worker.name}: public liability insurance ${expiryText(e)}`, href: "/r/team", level: e.state === "expired" ? "warning" : "action" });
  for (const h of db.hires.filter((x) => x.rooferId === rooferId)) {
    const idle = hireIdle(db, h, now);
    if (idle) out.push({ text: `${h.item} idle on hire — job finished ${idle.days} day${idle.days === 1 ? "" : "s"} ago, still being paid for — off-hire it`, href: "/r/hire", level: "warning" });
  }
  const rank = { warning: 0, action: 1, info: 2 } as const;
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

// ---------------- Automation ----------------
/** Queue reminders to each roofing company's owner. Idempotent: never queues the same reason + ref twice. Returns how many were queued. */
export function automateSafety(db: Db, now: number): number {
  let n = 0;
  const at = new Date(now).toISOString();
  for (const org of db.orgs.filter((o) => o.kind === "roofer")) {
    const owner = db.users.find((u) => u.orgId === org.id && u.role === "owner");
    const send = (reason: string, ref: string, body: string) => {
      if (db.messages.some((m) => m.orgId === org.id && m.reason === reason && m.ref === ref)) return;
      queueMessage(db, { orgId: org.id, channel: "sms", to: "owner", toName: owner?.name ?? "Owner", body, reason, ref }, at);
      n++;
    };
    for (const j of db.jobs.filter((x) => x.rooferId === org.id)) {
      const s = scaffoldState(j, now);
      if (s?.overdue) send(`scaffold inspection overdue ${s.nextDue}`, j.id, `${j.ref} ${j.address}: scaffold inspection is overdue (last one ${s.daysSince} days ago). Nobody should go up until it's inspected and tagged.`);
      else if (s?.due || s?.dueTomorrow) send(`scaffold inspection due ${s.nextDue}`, j.id, `${j.ref} ${j.address}: weekly scaffold inspection due ${s.due ? "today" : "tomorrow"}. Book it with ${j.scaffold?.company || "the scaffolder"}.`);
    }
    for (const { worker, card, e } of cardAlerts(db, org.id, now)) send(`card expiring ${card.type} ${card.expires}`, worker.id, `${worker.name}'s ${card.type} card ${expiryText(e)}. Book the renewal so they can stay on site.`);
    for (const { worker, e } of insuranceAlerts(db, org.id, now, INSURANCE_WARN_DAYS)) send(`subcontractor insurance expiring ${worker.insuranceExpires}`, worker.id, `${worker.name}'s public liability insurance ${expiryText(e)}. Ask for the new certificate before they're back on site.`);
    for (const h of db.hires.filter((x) => x.rooferId === org.id)) {
      const idle = hireIdle(db, h, now);
      if (idle) send("idle hire", h.id, `${h.item} from ${h.company} is still on hire but its job finished ${idle.days} day${idle.days === 1 ? "" : "s"} ago — costing £${h.dailyRate}/day. Off-hire it in D&G Roof Network OS.`);
    }
  }
  return n;
}
