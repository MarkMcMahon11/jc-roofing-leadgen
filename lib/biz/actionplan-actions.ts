"use server";
import { act, fail, no, type Result } from "../act";
import { canManage, companyName } from "./common";
import { ScaffoldInput } from "./scaffold";
import { approvePlan, markPlanRead, planFor } from "./actionplan";

/** Owner / office: save the scaffold take-off for a job (the browser's copy is only a preview). */
export async function saveScaffoldPlan(jobId: string, raw: unknown): Promise<Result> {
  const p = ScaffoldInput.safeParse(raw);
  if (typeof jobId !== "string" || !p.success) return fail("Check the sizes: walls 3 to 60 m long, 3 to 25 m deep, gutter 2 to 15 m up.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can plan the scaffold.");
    const job = db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
    if (job.status === "complete" || job.status === "cancelled") no("This job is finished.");
    job.scaffoldPlan = { ...p.data, at: now, by: user.id };
  });
}

/** The owner approves the action plan: it goes to every crew member on the job and the customer straight away. */
export async function approveActionPlan(jobId: string): Promise<Result> {
  if (typeof jobId !== "string") return fail("Invalid request.");
  let summary = "";
  const r = await act((db, { user, org }, now) => {
    if (org.kind !== "roofer") no("Not allowed.");
    const job = db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
    const out = approvePlan(db, job, user, planFor(db, job), companyName(org), now);
    if ("error" in out) no(out.error);
    const s = out as { sent: string[]; customer: boolean };
    summary = `${s.sent.length}|${s.customer ? 1 : 0}`;
  });
  return r.ok ? { ok: true, id: summary } : r;
}

/** A crew member taps "I've read the action plan". */
export async function readActionPlan(jobId: string): Promise<Result> {
  if (typeof jobId !== "string") return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    const job = db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
    if (!user.workerId || !job.crewIds.includes(user.workerId)) no("Only the crew on this job confirm the plan.");
    if (!markPlanRead(job, user.workerId!, now)) no("The plan hasn't been approved yet.");
  });
}
