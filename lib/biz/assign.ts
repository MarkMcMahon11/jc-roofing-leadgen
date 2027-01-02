// Crew assignment: who is on which job, clash checks, and telling people when they're put on (or taken off) a job.
import type { Db, Job } from "../types";
import { queueMessage } from "./common";
import { workDays } from "./weatherwatch";
import { dateOnly } from "../format";
import { planFor, planState, sendPlan } from "./actionplan";

/** workerId → dates they're booked, with the jobs. */
export function bookings(db: Db, rooferId: string, exceptJobId?: string) {
  const m = new Map<string, Map<string, string[]>>();
  for (const j of db.jobs.filter((x) => x.rooferId === rooferId && (x.status === "booked" || x.status === "in_progress") && x.id !== exceptJobId)) {
    for (const d of workDays(j)) for (const w of j.crewIds) {
      const days = m.get(w) ?? new Map<string, string[]>();
      days.set(d, [...(days.get(d) ?? []), j.ref]);
      m.set(w, days);
    }
  }
  return m;
}

/** For one job: which crew members are already on another job on any of its days. */
export function clashesFor(db: Db, job: Job, fromDay = ""): Map<string, { day: string; refs: string[] }[]> {
  const b = bookings(db, job.rooferId, job.id);
  const out = new Map<string, { day: string; refs: string[] }[]>();
  for (const w of db.workers.filter((x) => x.rooferId === job.rooferId)) {
    const hits = workDays(job).filter((d) => d >= fromDay).map((d) => ({ day: d, refs: b.get(w.id)?.get(d) ?? [] })).filter((x) => x.refs.length);
    if (hits.length) out.set(w.id, hits);
  }
  return out;
}

/**
 * Put a crew on a job. Everyone newly added is told the job, address, start date and who they're with (WhatsApp + their
 * own app account if they have one); anyone taken off is told too. Returns who was added / removed. Mutates db.
 */
export function assignCrew(db: Db, job: Job, crewIds: string[], now: string, companyName: string) {
  const before = new Set(job.crewIds);
  const after = [...new Set(crewIds)];
  const added = after.filter((w) => !before.has(w));
  const removed = [...before].filter((w) => !after.includes(w));
  job.crewIds = after;
  const names = after.map((w) => db.workers.find((x) => x.id === w)?.name.split(" ")[0]).filter(Boolean);
  const when = job.startDate ? `${dateOnly(job.startDate)}${job.days > 1 ? ` for ${job.days} days` : ""}` : "date to be confirmed";
  const tell = (workerId: string, text: string, reason: string) => {
    const w = db.workers.find((x) => x.id === workerId);
    if (!w) return;
    if (w.phone) queueMessage(db, { orgId: job.rooferId, channel: "whatsapp", to: w.phone, toName: w.name, body: text, reason, ref: job.id }, now);
    const account = db.users.find((u) => u.orgId === job.rooferId && u.workerId === workerId);
    if (account) db.notifications.unshift({ id: `asg_${job.id}_${workerId}_${Date.parse(now)}`, at: now, orgId: job.rooferId, userId: account.id, text, href: `/r/jobs/${job.id}`, level: "action", readBy: [] });
  };
  for (const w of added) tell(w, `You're on ${job.ref} ${job.title} at ${job.address}, starting ${when}. Crew: ${names.join(", ")}. Check the RAMS and the action plan in the app before you start. – ${companyName}`, "crew assigned");
  if (added.length && planState(job) === "approved") sendPlan(db, job, added, planFor(db, job), companyName, now); // new crew get the approved plan too
  for (const w of removed) tell(w, `Change of plan: you're no longer on ${job.ref} ${job.title} (${job.address}). – ${companyName}`, "crew removed");
  return { added, removed };
}
