"use server";
import { act, fail, no, nextId, type Result } from "../act";
import { ymd } from "../format";
import { canManage, workerName } from "./common";
import { MAX_SHIFT_HOURS, ukTimeToIso } from "./clock";
import type { Timesheet } from "../types";

type Where = { lat: number; lng: number; accuracy?: number } | null;
const okWhere = (w: unknown): Timesheet["where"] => {
  if (!w || typeof w !== "object") return undefined;
  const { lat, lng, accuracy } = w as Record<string, unknown>;
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return undefined;
  const acc = typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy >= 0 ? Math.round(Math.min(accuracy, 100_000)) : undefined;
  return { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5, ...(acc !== undefined ? { accuracy: acc } : {}) };
};

/** Clock a worker on to a job. Any roofer role; the job and worker must belong to the company. */
export async function clockIn(jobId: string, workerId: string, where: Where = null): Promise<Result> {
  if (typeof jobId !== "string" || typeof workerId !== "string") return fail("Pick the job and who you are.");
  const w = okWhere(where);
  return act((db, { org }, now) => {
    if (org.kind !== "roofer") no("Not allowed.");
    const job = db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
    if (job.status !== "booked" && job.status !== "in_progress") no("You can only clock on to a booked or on-site job.");
    const worker = db.workers.find((x) => x.id === workerId && x.rooferId === org.id) ?? no("Pick who you are.");
    if (!worker.active) no(`${worker.name} isn't an active worker.`);
    const today = ymd(Date.parse(now));
    const open = db.timesheets.find((t) => t.rooferId === org.id && t.workerId === workerId && !t.clockOut && t.date === today);
    if (open) no(`${worker.name} is already clocked in${open.jobId === jobId ? " on this job" : ` on ${db.jobs.find((j) => j.id === open.jobId)?.ref ?? "another job"}`}. Clock out first.`);
    const t: Timesheet = { id: nextId(db, "t"), rooferId: org.id, workerId, jobId, date: today, clockIn: now, ...(w ? { where: w } : {}) };
    db.timesheets.push(t);
    return t.id;
  });
}

export async function clockOut(timesheetId: string): Promise<Result> {
  if (typeof timesheetId !== "string") return fail("Invalid request.");
  return act((db, { org }, now) => {
    const t = db.timesheets.find((x) => x.id === timesheetId && x.rooferId === org.id) ?? no("Shift not found.");
    if (t.clockOut) no(`${workerName(db, t.workerId)} is already clocked out.`);
    if (t.date !== ymd(Date.parse(now))) no("That shift was on an earlier day. Ask the office to fix it in Timesheets.");
    if (Date.parse(now) <= Date.parse(t.clockIn)) no("Clock-out must be after clock-in.");
    t.clockOut = now;
  });
}

/** Office fix: set the clock-in / clock-out times (UK time, "HH:MM") on a shift. */
export async function fixTimesheet(timesheetId: string, inHm: string, outHm: string): Promise<Result> {
  if (typeof timesheetId !== "string" || typeof inHm !== "string" || typeof outHm !== "string") return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    if (!canManage(user.role)) no("Only the owner or office can fix timesheets.");
    const t = db.timesheets.find((x) => x.id === timesheetId && x.rooferId === org.id) ?? no("Shift not found.");
    const a = ukTimeToIso(t.date, inHm) ?? no("Enter the clock-in time as HH:MM.");
    const b = ukTimeToIso(t.date, outHm) ?? no("Enter the clock-out time as HH:MM.");
    const h = (Date.parse(b) - Date.parse(a)) / 3_600_000;
    if (h <= 0) no("Clock-out must be after clock-in.");
    if (h > MAX_SHIFT_HOURS) no(`A shift can't be longer than ${MAX_SHIFT_HOURS} hours.`);
    if (Date.parse(b) > Date.parse(now)) no("Clock-out can't be in the future.");
    t.clockIn = a;
    t.clockOut = b;
  });
}

/** Office: remove a shift entered by mistake. */
export async function deleteTimesheet(timesheetId: string): Promise<Result> {
  if (typeof timesheetId !== "string") return fail("Invalid request.");
  return act((db, { user, org }) => {
    if (!canManage(user.role)) no("Only the owner or office can remove shifts.");
    if (!db.timesheets.some((x) => x.id === timesheetId && x.rooferId === org.id)) no("Shift not found.");
    db.timesheets = db.timesheets.filter((x) => x.id !== timesheetId);
  });
}
