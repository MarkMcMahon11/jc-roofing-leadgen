"use server";
import { z } from "zod";
import { act, fail, no, type Result } from "../act";
import { canManage, companyName } from "./common";
import { tellScaffoldUp } from "./actionplan";
import { ymd } from "../format";
import type { Db, Job, Org, User } from "../types";

const Id = z.string().min(1).max(60);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const OptDay = Day.optional().or(z.literal(""));
const Text = (max: number) => z.string().trim().max(max);

function jobFor(db: Db, org: Org, jobId: string): Job {
  if (org.kind !== "roofer") no("Not allowed.");
  return db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
}
const mustManage = (user: User) => {
  if (!canManage(user.role)) no("Only the owner or office can change this.");
};
const mustBeOpen = (job: Job) => {
  if (job.status === "complete" || job.status === "cancelled") no("This job is closed.");
};

/** A crew member on the job confirms they've read the RAMS. Crew, office or owner can record it on their behalf. */
export async function signRams(jobId: string, workerId: string): Promise<Result> {
  if (!Id.safeParse(jobId).success || !Id.safeParse(workerId).success) return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    const job = jobFor(db, org, jobId);
    if (!canManage(user.role) && user.role !== "crew") no("Not allowed.");
    mustBeOpen(job);
    if (!job.crewIds.includes(workerId)) no("That person isn't on this job's crew.");
    job.rams ??= { signed: [] };
    if (job.rams.signed.some((s) => s.workerId === workerId)) no("Already signed.");
    job.rams.signed.push({ workerId, at: now });
  });
}

const Rams = z.object({ hazards: z.array(Text(120)).max(30), method: Text(3000) });
export async function updateRams(jobId: string, input: z.input<typeof Rams>): Promise<Result> {
  const p = Rams.safeParse(input);
  if (!Id.safeParse(jobId).success || !p.success) return fail("Check the RAMS.");
  return act((db, { user, org }) => {
    mustManage(user);
    const job = jobFor(db, org, jobId);
    mustBeOpen(job);
    const hazards = p.data.hazards.filter(Boolean);
    const changed = JSON.stringify(hazards) !== JSON.stringify(job.rams?.hazards ?? []) || p.data.method !== (job.rams?.method ?? "");
    // Changing the RAMS means everyone has to read it again.
    job.rams = { hazards: hazards.length ? hazards : undefined, method: p.data.method || undefined, signed: changed ? [] : job.rams?.signed ?? [] };
  });
}

/** Weekly scaffold inspection done today. Crew can record it (they see the tag on site). */
export async function recordScaffoldInspection(jobId: string): Promise<Result> {
  if (!Id.safeParse(jobId).success) return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    const job = jobFor(db, org, jobId);
    if (!canManage(user.role) && user.role !== "crew") no("Not allowed.");
    if (!job.scaffold) no("No scaffold recorded on this job.");
    if (job.scaffold!.struckAt) no("The scaffold has been taken down.");
    job.scaffold!.lastInspection = ymd(Date.parse(now));
  });
}

const Scaffold = z.object({ company: Text(80).min(2, "Scaffold company"), erectedAt: Day, lastInspection: OptDay, struckAt: OptDay });
export async function saveScaffold(jobId: string, input: z.input<typeof Scaffold> | null): Promise<Result> {
  if (!Id.safeParse(jobId).success) return fail("Invalid request.");
  const p = input === null ? null : Scaffold.safeParse(input);
  if (p && !p.success) return fail(p.error.issues[0]?.message ?? "Check the scaffold details.");
  return act((db, { user, org }, now) => {
    mustManage(user);
    const job = jobFor(db, org, jobId);
    if (!p) {
      job.scaffold = undefined;
      return;
    }
    const v = p.data!;
    if (v.struckAt && v.struckAt < v.erectedAt) no("Struck date is before it went up.");
    const wasUp = !!job.scaffold && job.scaffold.erectedAt <= ymd(Date.parse(now));
    job.scaffold = { ...job.scaffold, company: v.company, erectedAt: v.erectedAt, lastInspection: v.lastInspection || undefined, struckAt: v.struckAt || undefined };
    // The scaffold's up (today or earlier) and wasn't before: the crew are told the job's ready to start.
    if (!wasUp && !v.struckAt && v.erectedAt <= ymd(Date.parse(now)) && (job.status === "booked" || job.status === "in_progress")) tellScaffoldUp(db, job, companyName(org), now);
  });
}

const Skip = z.object({
  company: Text(80).min(2, "Skip company"), size: Text(30), deliveredAt: OptDay, collectedAt: OptDay,
  wtnRef: Text(40), permitNeeded: z.boolean(), permitRef: Text(40),
});
export async function saveSkip(jobId: string, input: z.input<typeof Skip> | null): Promise<Result> {
  if (!Id.safeParse(jobId).success) return fail("Invalid request.");
  const p = input === null ? null : Skip.safeParse(input);
  if (p && !p.success) return fail(p.error.issues[0]?.message ?? "Check the skip details.");
  return act((db, { user, org }) => {
    mustManage(user);
    const job = jobFor(db, org, jobId);
    if (!p) {
      job.skip = undefined;
      return;
    }
    const v = p.data!;
    if (v.deliveredAt && v.collectedAt && v.collectedAt < v.deliveredAt) no("Collected before it was delivered?");
    job.skip = { company: v.company, size: v.size, deliveredAt: v.deliveredAt || undefined, collectedAt: v.collectedAt || undefined, wtnRef: v.wtnRef || undefined, permitNeeded: v.permitNeeded, permitRef: v.permitNeeded ? v.permitRef || undefined : undefined };
  });
}

const Asb = z.enum(["not_needed", "survey_booked", "survey_clear", "found"]);
export async function setAsbestos(jobId: string, status: string): Promise<Result> {
  const p = Asb.safeParse(status);
  if (!Id.safeParse(jobId).success || !p.success) return fail("Invalid request.");
  return act((db, { user, org }) => {
    mustManage(user);
    jobFor(db, org, jobId).asbestos = p.data;
  });
}
