"use server";
// Emergency call-outs from homeowners: the crew marks "arrived" and then "made safe" (what was done, and whether a
// permanent repair is still needed). The homeowner sees each step live and confirms, or reports it isn't right.
import { act, fail, no, notify, type Result } from "../act";
import { canManage } from "./common";
import { ymd } from "../format";
import { requestOfJob } from "./marketplace";
import type { Db, Job } from "../types";

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

function calloutJob(db: Db, jobId: string, orgId: string) {
  const job = db.jobs.find((j) => j.id === jobId && j.rooferId === orgId) ?? no("Job not found.");
  const req = requestOfJob(db, job);
  if (!req || req.kind !== "emergency") no("This isn't an emergency call-out.");
  if (job.status === "cancelled") no("This job was cancelled.");
  return { job, req: req! };
}

function arrive(job: Job, req: Db["serviceRequests"][number], by: string, name: string, now: string) {
  if (job.callout?.arrivedAt) return;
  job.callout = { ...job.callout, arrivedAt: now, arrivedBy: by };
  if (job.status === "quoted" || job.status === "booked") { job.status = "in_progress"; job.startDate ??= ymd(Date.parse(now)); }
  job.log = [...(job.log ?? []), { at: now, by, text: `Crew arrived on site (${name})` }];
  req.timeline.push({ at: now, text: `The crew arrived at ${hhmm(now)}` });
}

/** Any roofer on the job (crew phone or office): the crew has arrived at the house. */
export async function markArrived(jobId: string): Promise<Result> {
  if (typeof jobId !== "string") return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer") no("Not allowed.");
    const { job, req } = calloutJob(db, jobId, org.id);
    if (job.callout?.arrivedAt) no("Already marked as arrived.");
    arrive(job, req, user.id, user.name, now);
    if (!canManage(user.role)) notify(db, org.id, `${user.name} arrived at ${job.ref} (emergency in ${job.town})`, `/r/jobs/${job.id}`, "info", ["owner", "office"]);
  });
}

/**
 * Made safe: what was done, and whether a permanent repair is still needed. With no follow-up the job is complete;
 * with follow-up it goes back to a quote for the permanent repair. Can be sent again after the homeowner reports a problem.
 */
export async function markMadeSafe(jobId: string, note: string, followUp: boolean): Promise<Result> {
  if (typeof jobId !== "string" || typeof note !== "string" || typeof followUp !== "boolean") return fail("Invalid request.");
  const text = note.trim().slice(0, 600);
  if (text.length < 8) return fail("Say briefly what you did (the homeowner sees this).");
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer") no("Not allowed.");
    const { job, req } = calloutJob(db, jobId, org.id);
    if (job.callout?.madeSafeAt && !job.callout.homeownerIssue) no("Already marked as made safe.");
    arrive(job, req, user.id, user.name, now); // made safe implies the crew got there
    const again = !!job.callout?.homeownerIssue;
    job.callout = { ...job.callout, madeSafeAt: now, madeSafeBy: user.id, note: text, followUp, homeownerIssue: undefined, homeownerOkAt: undefined };
    if (followUp) {
      job.status = "quoted";
      job.completedAt = undefined;
      job.log = [...(job.log ?? []), { at: now, by: user.id, text: `Made safe — permanent repair still needed, send the homeowner a quote. ${text}` }];
    } else {
      job.status = "complete";
      job.completedAt = now;
      job.log = [...(job.log ?? []), { at: now, by: user.id, text: `Made safe and finished. ${text}` }];
    }
    req.timeline.push({ at: now, text: `${again ? "Fixed again" : "Made safe"} at ${hhmm(now)}${followUp ? " — a permanent repair is still needed; they'll send a quote" : ""}` });
    // The owner / office hear about it rather than having to do it
    if (!canManage(user.role)) notify(db, org.id, followUp ? `${job.ref}: made safe by ${user.name} — permanent repair still needed, send the homeowner a quote` : `${job.ref}: made safe and finished by ${user.name} — “${text.slice(0, 80)}”`, `/r/jobs/${job.id}`, followUp ? "action" : "info", ["owner", "office"]);
  });
}

/** Office: the homeowner's complaint was sorted over the phone (no visit needed). Clears the alert; the homeowner sees it. */
export async function resolveCalloutIssue(jobId: string, note: string): Promise<Result> {
  if (typeof jobId !== "string" || typeof note !== "string") return fail("Invalid request.");
  const text = note.trim().slice(0, 300);
  if (text.length < 5) return fail("Say how it was sorted.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can do this.");
    const { job, req } = calloutJob(db, jobId, org.id);
    if (!job.callout?.homeownerIssue) no("There's no open complaint on this job.");
    job.callout = { ...job.callout, homeownerIssue: undefined };
    if (job.status === "in_progress" && !job.callout.followUp) { job.status = "complete"; job.completedAt = now; }
    job.log = [...(job.log ?? []), { at: now, by: user.id, text: `Homeowner's complaint sorted by phone: ${text}` }];
    req.timeline.push({ at: now, text: `${org.short} sorted it with you: ${text}` });
  });
}
