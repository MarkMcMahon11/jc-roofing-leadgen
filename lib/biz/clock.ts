// Crew clock-in helpers (pure: no I/O). Hours come from timesheets; a shift with no clock-out counts up to now
// while it is still the same day (capped), and as 0 hours once the day is over (it needs fixing by the office).
import type { Db, Job, Timesheet } from "../types";
import { ymd } from "../format";

const HOUR = 3_600_000;
export const MAX_SHIFT_HOURS = 14;

/** Hours worked on one timesheet. Open shifts count up to `now` on the same day only. */
export function shiftHours(t: Timesheet, now: number): number {
  const a = Date.parse(t.clockIn);
  if (!Number.isFinite(a)) return 0;
  if (t.clockOut) {
    const b = Date.parse(t.clockOut);
    return Number.isFinite(b) && b > a ? Math.min(MAX_SHIFT_HOURS, (b - a) / HOUR) : 0;
  }
  if (t.date !== ymd(now)) return 0;
  return Math.max(0, Math.min(MAX_SHIFT_HOURS, (now - a) / HOUR));
}

/** A shift from an earlier day that was never clocked out. */
export const missingClockOut = (t: Timesheet, now: number) => !t.clockOut && t.date < ymd(now);

/** The worker's shift that is clocked in right now (today, not clocked out). */
export const openShift = (db: Db, workerId: string, now: number) =>
  db.timesheets.find((t) => t.workerId === workerId && !t.clockOut && t.date === ymd(now));

/** £ day rate for a shift: the rate when it was worked, else the worker's current rate. */
export const shiftRate = (db: Db, t: Timesheet) => t.rate ?? db.workers.find((x) => x.id === t.workerId)?.dayRate ?? 0;

/** £ cost of a shift: hours / 8 × the day rate it was worked at. */
export function shiftCost(db: Db, t: Timesheet, now: number): number {
  return (shiftHours(t, now) / 8) * shiftRate(db, t);
}

/** Does a time range overlap another shift of the same worker (so hours are never paid twice)? */
export const overlaps = (db: Db, t: Pick<Timesheet, "id" | "workerId" | "rooferId">, a: string, b: string, now: number) =>
  db.timesheets.some((x) => x.id !== t.id && x.workerId === t.workerId && x.rooferId === t.rooferId &&
    Date.parse(x.clockIn) < Date.parse(b) && Date.parse(x.clockOut ?? new Date(Math.min(now, Date.parse(x.clockIn) + MAX_SHIFT_HOURS * 3_600_000)).toISOString()) > Date.parse(a));

/** Jobs the crew can clock on to: booked or on site, today's first. */
export function clockableJobs(db: Db, rooferId: string, now: number): (Job & { today: boolean })[] {
  const today = ymd(now);
  return db.jobs
    .filter((j) => j.rooferId === rooferId && (j.status === "in_progress" || j.status === "booked"))
    .map((j) => ({ ...j, today: j.status === "in_progress" || (!!j.startDate && j.startDate <= today) }))
    .sort((a, b) => Number(b.today) - Number(a.today) || (a.startDate ?? "9").localeCompare(b.startDate ?? "9"));
}

/** Monday (YYYY-MM-DD) of the week containing the given date string. */
export function mondayOf(d: string): string {
  const t = Date.parse(`${d}T12:00:00Z`);
  const dow = new Date(t).getUTCDay(); // 0 = Sunday
  return new Date(t - ((dow + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
}
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Turn a UK wall-clock time ("07:45") on a date into an ISO instant (handles BST/GMT). */
export function ukTimeToIso(date: string, hm: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hm)) return null;
  const guess = Date.parse(`${date}T${hm}:00Z`);
  if (!Number.isFinite(guess)) return null;
  const off = (t: number) => {
    const s = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", timeZoneName: "shortOffset" }).formatToParts(new Date(t)).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
    const m = /GMT([+-]\d+)?/.exec(s);
    return m?.[1] ? Number(m[1]) * HOUR : 0;
  };
  return new Date(guess - off(guess - off(guess))).toISOString();
}

/** "07:45" in UK time for an ISO instant. */
export const ukHm = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
