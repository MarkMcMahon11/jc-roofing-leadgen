"use server";
import { act, fail, no, nextId, notify, type Result } from "../act";
import { ymd } from "../format";
import { canManage, workerName } from "./common";
import { MAX_SHIFT_HOURS, overlaps, ukHm, ukTimeToIso } from "./clock";
import { autoJob } from "./hours";
import type { Db, Timesheet, User } from "../types";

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
    const t: Timesheet = { id: nextId(db, "t"), rooferId: org.id, workerId, jobId, date: today, clockIn: now, rate: worker.dayRate, ...(w ? { where: w } : {}) };
    db.timesheets.push(t);
    return t.id;
  });
}

export async function clockOut(timesheetId: string): Promise<Result> {
  if (typeof timesheetId !== "string") return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    const t = db.timesheets.find((x) => x.id === timesheetId && x.rooferId === org.id) ?? no("Shift not found.");
    if (!canManage(user.role) && user.workerId !== t.workerId) no("You can only clock yourself out. Ask the office to clock someone else out.");
    if (t.clockOut) no(`${workerName(db, t.workerId)} is already clocked out.`);
    if (t.date !== ymd(Date.parse(now))) no("That shift was on an earlier day. Ask the office to fix it in Timesheets.");
    if (Date.parse(now) <= Date.parse(t.clockIn)) no("Clock-out must be after clock-in.");
    t.clockOut = now;
    if (user.workerId !== t.workerId) changed(db, t, user, `Clocked out at ${ukHm(now)} by ${user.name}`);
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
    if (t.workerId === user.workerId && user.role !== "owner") no("Ask the owner to change your own hours.");
    if (overlaps(db, t, a, b, Date.parse(now))) no("Those times overlap another shift for the same person — fix that one first.");
    const was = `${ukHm(t.clockIn)}–${t.clockOut ? ukHm(t.clockOut) : "?"}`;
    if (was === `${inHm}–${outHm}`) return;
    t.clockIn = a;
    t.clockOut = b;
    changed(db, t, user, `${user.name} changed ${was} to ${inHm}–${outHm}${t.ask ? ` (you said you finished at ${ukHm(t.ask.out)})` : ""}`);
    delete t.ask;
  });
}

/** Office: remove a shift entered by mistake. */
export async function deleteTimesheet(timesheetId: string): Promise<Result> {
  if (typeof timesheetId !== "string") return fail("Invalid request.");
  return act((db, { user, org }) => {
    if (!canManage(user.role)) no("Only the owner or office can remove shifts.");
    const t = db.timesheets.find((x) => x.id === timesheetId && x.rooferId === org.id) ?? no("Shift not found.");
    db.timesheets = db.timesheets.filter((x) => x.id !== timesheetId);
    const acct = db.users.find((u) => u.orgId === org.id && u.workerId === t.workerId);
    if (acct && acct.id !== user.id) notify(db, org.id, `${user.name} removed your shift on ${t.date} (in at ${ukHm(t.clockIn)}) as entered by mistake — ask them if that's wrong`, "/r/hours", "info", undefined, acct.id);
  });
}

/** Record a change made to someone's hours after the fact, and tell them (full transparency). */
function changed(db: Db, t: Timesheet, by: User, what: string, at = new Date().toISOString()) {
  t.changes = [...(t.changes ?? []), { at, by: by.id, what }];
  const acct = db.users.find((u) => u.orgId === t.rooferId && u.workerId === t.workerId);
  if (acct && acct.id !== by.id) notify(db, t.rooferId, `Your hours on ${t.date} were changed: ${what}`, "/r/hours", "info", undefined, acct.id);
}

/** The worker's own one-tap clock-in (their account is linked to their crew record). Picks today's job by itself
 *  when they're named on exactly one; otherwise they choose. Location is optional and never blocks it. */
export async function clockMeIn(jobId: string | null, where: Where = null): Promise<Result> {
  if (jobId !== null && typeof jobId !== "string") return fail("Invalid request.");
  const w = okWhere(where);
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer") no("Not allowed.");
    const worker = db.workers.find((x) => x.id === user.workerId && x.rooferId === org.id) ?? no("Your account isn't linked to a crew record yet. Ask the office.");
    if (!worker.active) no("You're not set as an active worker. Ask the office.");
    const today = ymd(Date.parse(now));
    const open = db.timesheets.find((t) => t.rooferId === org.id && t.workerId === worker.id && !t.clockOut && t.date === today);
    if (open) no(`You're already clocked in on ${db.jobs.find((j) => j.id === open.jobId)?.ref ?? "a job"} since ${ukHm(open.clockIn)}.`);
    const job = jobId ? db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) : autoJob(db, org.id, worker.id, Date.parse(now));
    if (!job) no("Pick the job you're on today.");
    if (job!.status !== "booked" && job!.status !== "in_progress") no("You can only clock on to a booked or on-site job.");
    const t: Timesheet = { id: nextId(db, "t"), rooferId: org.id, workerId: worker.id, jobId: job!.id, date: today, clockIn: now, self: true, rate: worker.dayRate, ...(w ? { where: w } : {}) };
    db.timesheets.push(t);
    return t.id;
  });
}

/** The worker ends their own shift for the day. */
export async function clockMeOut(where: Where = null): Promise<Result> {
  const w = okWhere(where);
  return act((db, { user, org }, now) => {
    if (!user.workerId) no("Your account isn't linked to a crew record yet.");
    const t = db.timesheets.find((x) => x.rooferId === org.id && x.workerId === user.workerId && !x.clockOut && x.date === ymd(Date.parse(now))) ?? no("You're not clocked in.");
    if (Date.parse(now) <= Date.parse(t.clockIn)) no("Clock-out must be after clock-in.");
    t.clockOut = now;
    if (w) t.outWhere = w;
  });
}

/** Forgot to clock out on an earlier day: the worker says when they finished; the owner / office approves it. */
export async function askClockOut(timesheetId: string, outHm: string, note: string): Promise<Result> {
  if (typeof timesheetId !== "string" || typeof outHm !== "string" || typeof note !== "string") return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    const t = db.timesheets.find((x) => x.id === timesheetId && x.rooferId === org.id && x.workerId === user.workerId) ?? no("Shift not found.");
    if (t.clockOut) no("That shift is already clocked out.");
    if (t.date >= ymd(Date.parse(now))) no("Today's shift: just tap Clock out.");
    const out = ukTimeToIso(t.date, outHm) ?? no("Enter the time you finished as HH:MM.");
    const h = (Date.parse(out) - Date.parse(t.clockIn)) / 3_600_000;
    if (h <= 0) no(`That's before you clocked in (${ukHm(t.clockIn)}).`);
    if (h > MAX_SHIFT_HOURS) no(`A shift can't be longer than ${MAX_SHIFT_HOURS} hours.`);
    if (overlaps(db, t, t.clockIn, out, Date.parse(now))) no("That runs into another of your shifts — check the time.");
    t.ask = { out, at: now, by: user.id, ...(note.trim() ? { note: note.trim().slice(0, 200) } : {}) };
    notify(db, org.id, `${user.name} forgot to clock out on ${t.date} and says they finished at ${outHm} — approve it in Timesheets`, "/r/timesheets", "action", ["owner", "office"]);
  });
}

/** Owner / office: accept the worker's own finish time. */
export async function approveAsk(timesheetId: string): Promise<Result> {
  if (typeof timesheetId !== "string") return fail("Invalid request.");
  return act((db, { user, org }) => {
    if (!canManage(user.role)) no("Only the owner or office can approve hours.");
    const t = db.timesheets.find((x) => x.id === timesheetId && x.rooferId === org.id) ?? no("Shift not found.");
    if (!t.ask) no("Nothing waiting on that shift.");
    if (t.workerId === user.workerId && user.role !== "owner") no("Ask the owner to approve your own hours.");
    if (overlaps(db, t, t.clockIn, t.ask!.out, Date.now())) no("That finish time runs into another shift — change it instead.");
    if (t.clockOut) no("That shift is already clocked out.");
    t.clockOut = t.ask!.out;
    changed(db, t, user, `${user.name} approved your finish time of ${ukHm(t.ask!.out)}`);
    delete t.ask;
  });
}
