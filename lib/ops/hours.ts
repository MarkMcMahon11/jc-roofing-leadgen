// Hours and pay: the crew clock in and out (on WhatsApp, or the office does it on the dashboard), and this turns the
// timesheets into plain numbers (today, this week, this month, the tax year; hours and pay) and watches them for the
// owner. Rules only, no guessing: forgotten clock-outs (with the worker's own "I finished at …" waiting for approval),
// still on the clock late, very long shifts, over 48 hours in a week, no day off in 7, too little rest between shifts,
// clocked on to a job they aren't named on, and named crew not clocked in by mid-morning.
// Pure functions (no I/O), so they can be tested. Pay = hours / 8 × day rate, before tax/NI or the CIS deduction.

import { isRealDay } from "@/lib/dates";
import { addDays, TZ, ukDate } from "./format";
import type { CisStatus, CrewMember, FleetDB, Job, Timesheet } from "./types";

const HOUR = 3_600_000;
export const MAX_SHIFT_HOURS = 14; // a shift still open (or a forgotten clock-out being fixed) never counts for more than this
export const LONG_SHIFT = 10; // hours
export const WEEK_LIMIT = 48; // Working Time Regulations: 48 hours a week on average unless they've opted out in writing
export const REST_HOURS = 11; // 11 hours' rest between working days
export const LATE_ON_CLOCK = "19:00"; // still clocked in after this (UK time) → probably forgot
export const START_BY = "09:30"; // named crew on a live job not clocked in by this → the owner hears

export const CIS_RATE: Record<CisStatus, number> = { gross: 0, net20: 0.2, net30: 0.3 };
export const CIS_LABEL: Record<CisStatus, string> = { gross: "Gross (0% held back)", net20: "Registered (20% held back)", net30: "Not registered (30% held back)" };

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const dayOf = (now: number) => ukDate(new Date(now));

// built once: creating an Intl formatter is slow, and these run for every shift on screen
const OFFSET_FMT = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, timeZoneName: "shortOffset" });
const HM_FMT = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Turn a UK wall-clock time ("07:45") on a date into an ISO instant (handles BST/GMT). */
export function ukTimeToIso(date: string, hm: string): string | null {
  if (!isRealDay(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hm)) return null;
  const guess = Date.parse(`${date}T${hm}:00Z`);
  if (!Number.isFinite(guess)) return null;
  const off = (t: number) => {
    const s = OFFSET_FMT.formatToParts(new Date(t)).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
    const m = /GMT([+-]\d+)?/.exec(s);
    return m?.[1] ? Number(m[1]) * HOUR : 0;
  };
  return new Date(guess - off(guess - off(guess))).toISOString();
}

/** "07:45" in UK time for an ISO instant. */
export const ukHm = (iso: string) => HM_FMT.format(new Date(iso));
const ukAt = (d: string, hm: string) => Date.parse(ukTimeToIso(d, hm) ?? `${d}T${hm}:00Z`);

/** Monday (YYYY-MM-DD) of the week containing the given day. */
export function mondayOf(d: string): string {
  const dow = new Date(`${d}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(d, -((dow + 6) % 7));
}

/** UK tax year start (6 April) for a day. */
export function taxYearStart(d: string): string {
  const y = Number(d.slice(0, 4));
  return d >= `${y}-04-06` ? `${y}-04-06` : `${y - 1}-04-06`;
}

/** Hours worked on one timesheet. A shift still open counts up to now, but only on its own day. */
export function shiftHours(t: Timesheet, now: number): number {
  const a = Date.parse(t.clockIn);
  if (!Number.isFinite(a)) return 0;
  if (t.clockOut) {
    const b = Date.parse(t.clockOut);
    // a finished shift counts in full (saving checks it's under 24 h and Hours checks flag long ones); only a shift still open is capped
    return Number.isFinite(b) && b > a ? Math.min(24, (b - a) / HOUR) : 0;
  }
  if (t.date !== dayOf(now)) return 0;
  return Math.max(0, Math.min(MAX_SHIFT_HOURS, (now - a) / HOUR));
}

/** A shift from an earlier day that was never clocked out: it counts as 0 hours until it is fixed. */
export const missingClockOut = (t: Timesheet, now: number) => !t.clockOut && t.date < dayOf(now);

/** The person's shift that is on the clock right now. */
export const openShift = (db: FleetDB, crewId: string, now: number) => db.timesheets.find((t) => t.crewId === crewId && !t.clockOut && t.date === dayOf(now));

/** £ day rate for a shift: the rate when it was worked, else the person's current rate. */
export const shiftRate = (db: FleetDB, t: Timesheet) => t.rate ?? db.crew.find((c) => c.id === t.crewId)?.dayRate ?? 0;

/** £ for one shift (rounded to the penny, like a payslip line). */
export const shiftPay = (db: FleetDB, t: Timesheet, now: number) => r2((shiftHours(t, now) / 8) * shiftRate(db, t));

/** Would this time range overlap another shift of the same person (so hours are never paid twice)? */
export function overlapsShift(db: FleetDB, crewId: string, inIso: string, outIso: string | undefined, now: number, exceptId?: string): Timesheet | undefined {
  const a = Date.parse(inIso);
  const b = outIso ? Date.parse(outIso) : Math.min(now, a + MAX_SHIFT_HOURS * HOUR);
  return db.timesheets.find((x) => {
    if (x.id === exceptId || x.crewId !== crewId) return false;
    const xa = Date.parse(x.clockIn);
    const xb = x.clockOut ? Date.parse(x.clockOut) : x.date === dayOf(now) ? Math.max(now, xa + 1) : xa + 1;
    return xa < b && xb > a;
  });
}

const liveOn = (j: Job, day: string) => j.kind === "job" && j.status !== "cancelled" && j.status !== "done" && j.date <= day && (j.endDate ?? j.date) >= day;

/** Jobs someone can clock on to today: the ones they're named on first, then the other jobs running today. */
export function jobsToClock(db: FleetDB, crewId: string, now: number): (Job & { mine: boolean })[] {
  const day = dayOf(now);
  return db.jobs
    .filter((j) => j.kind === "job" && (liveOn(j, day) || j.status === "in_progress"))
    .map((j) => ({ ...j, mine: j.crewIds.includes(crewId) }))
    .sort((a, b) => Number(b.mine) - Number(a.mine) || a.date.localeCompare(b.date));
}

/** The one job to clock straight on to, or undefined when they need to choose. */
export function autoJob(db: FleetDB, crewId: string, now: number): Job | undefined {
  const mineToday = jobsToClock(db, crewId, now).filter((j) => j.mine);
  return mineToday.length === 1 ? mineToday[0] : undefined;
}

export type Period = { hours: number; days: number; pay: number; shifts: number };
export type CrewHours = {
  crew: CrewMember;
  open?: Timesheet;
  today: Period;
  week: Period & { from: string; perDay: { date: string; hours: number }[] };
  lastWeek: Period & { from: string };
  month: Period & { from: string };
  taxYear: Period & { from: string };
  avgWeek: number; // average over the 4 full weeks before this one (weeks they worked)
  cis?: { rate: number; heldYear: number; netYear: number }; // subcontractors: what is held back for HMRC
  forgotten: Timesheet[];
};

/** Everything about one person's hours and pay, organised. */
export function crewHours(db: FleetDB, crewId: string, now: number): CrewHours | null {
  const crew = db.crew.find((c) => c.id === crewId);
  if (!crew) return null;
  const today = dayOf(now);
  const mine = db.timesheets.filter((t) => t.crewId === crewId);
  const period = (from: string, to: string): Period => {
    const ts = mine.filter((t) => t.date >= from && t.date <= to);
    return {
      hours: r2(ts.reduce((s, t) => s + shiftHours(t, now), 0)),
      days: new Set(ts.filter((t) => shiftHours(t, now) > 0).map((t) => t.date)).size,
      pay: r2(ts.reduce((s, t) => s + shiftPay(db, t, now), 0)),
      shifts: ts.length,
    };
  };
  const mon = mondayOf(today);
  const perDay = Array.from({ length: 7 }, (_, i) => addDays(mon, i)).map((date) => ({ date, hours: r2(mine.filter((t) => t.date === date).reduce((s, t) => s + shiftHours(t, now), 0)) }));
  const monthFrom = `${today.slice(0, 7)}-01`;
  const tyFrom = taxYearStart(today);
  const taxYear = { ...period(tyFrom, today), from: tyFrom };
  const prev4 = [1, 2, 3, 4].map((k) => period(addDays(mon, -7 * k), addDays(mon, -7 * k + 6)).hours).filter((h) => h > 0);
  const rate = crew.employment === "subcontractor" ? CIS_RATE[crew.cis ?? "net30"] : undefined;
  const held = rate === undefined ? 0 : r2(mine.filter((t) => t.date >= tyFrom && t.date <= today).reduce((s, t) => s + r2(shiftPay(db, t, now) * rate), 0));
  return {
    crew,
    open: mine.find((t) => !t.clockOut && t.date === today),
    today: period(today, today),
    week: { ...period(mon, addDays(mon, 6)), from: mon, perDay },
    lastWeek: { ...period(addDays(mon, -7), addDays(mon, -1)), from: addDays(mon, -7) },
    month: { ...period(monthFrom, today), from: monthFrom },
    taxYear,
    avgWeek: prev4.length ? r2(prev4.reduce((s, x) => s + x, 0) / prev4.length) : 0,
    ...(rate !== undefined ? { cis: { rate, heldYear: held, netYear: r2(taxYear.pay - held) } } : {}),
    forgotten: mine.filter((t) => missingClockOut(t, now)).sort((a, b) => b.date.localeCompare(a.date)),
  };
}

/** One week for the whole team: hours per person per day, and their pay. */
export function weekGrid(db: FleetDB, monday: string, now: number) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const rows = db.crew
    .filter((c) => c.status === "active" || db.timesheets.some((t) => t.crewId === c.id && t.date >= monday && t.date <= days[6]))
    .map((c) => {
      const ts = db.timesheets.filter((t) => t.crewId === c.id && t.date >= monday && t.date <= days[6]);
      const perDay = days.map((d) => r2(ts.filter((t) => t.date === d).reduce((s, t) => s + shiftHours(t, now), 0)));
      const pay = r2(ts.reduce((s, t) => s + shiftPay(db, t, now), 0));
      const rate = c.employment === "subcontractor" ? CIS_RATE[c.cis ?? "net30"] : 0;
      return { crew: c, perDay, hours: r2(perDay.reduce((s, h) => s + h, 0)), pay, cisHeld: r2(ts.reduce((s, t) => s + r2(shiftPay(db, t, now) * rate), 0)), noRate: ts.length > 0 && !c.dayRate && ts.some((t) => !t.rate) };
    });
  return { days, rows, hours: r2(rows.reduce((s, r) => s + r.hours, 0)), pay: r2(rows.reduce((s, r) => s + r.pay, 0)) };
}

/** Hours and labour cost booked to one job. */
export function jobLabour(db: FleetDB, jobId: string, now: number) {
  const ts = db.timesheets.filter((t) => t.jobId === jobId);
  return { hours: r2(ts.reduce((s, t) => s + shiftHours(t, now), 0)), cost: r2(ts.reduce((s, t) => s + shiftPay(db, t, now), 0)), shifts: ts.length };
}

/** A spreadsheet of timesheets (one person, or everyone) between two days. */
export function hoursCsv(db: FleetDB, from: string, to: string, now: number, crewId?: string): string {
  const esc = (v: string | number) => {
    const s = String(v);
    const formula = /^[=+\-@\t\r]/.test(s);
    return /[",\n\r\t]/.test(s) || formula ? `"${(formula ? "'" : "") + s.replace(/"/g, '""')}"` : s;
  };
  const head = ["Date", "Name", "Job", "Clock in", "Clock out", "Hours", "Day rate (£)", "Pay before deductions (£)", "CIS held back (£)", "Changed by the office"];
  const rows = db.timesheets
    .filter((t) => t.date >= from && t.date <= to && (!crewId || t.crewId === crewId))
    .sort((a, b) => a.clockIn.localeCompare(b.clockIn))
    .map((t) => {
      const c = db.crew.find((x) => x.id === t.crewId);
      const j = db.jobs.find((x) => x.id === t.jobId);
      const pay = shiftPay(db, t, now);
      const cis = c?.employment === "subcontractor" ? r2(pay * CIS_RATE[c.cis ?? "net30"]) : 0;
      return [t.date, c?.name ?? "", j ? `${j.title}${j.customer ? ` (${j.customer})` : ""}` : "", ukHm(t.clockIn), t.clockOut ? ukHm(t.clockOut) : "not clocked out", shiftHours(t, now).toFixed(2), shiftRate(db, t).toFixed(2), pay.toFixed(2), cis.toFixed(2), (t.changes ?? []).map((x) => x.what).join("; ")];
    });
  return [head, ...rows].map((r) => r.map(esc).join(",")).join("\n") + "\n";
}

export type HoursFinding = { key: string; level: "warning" | "action" | "info"; crewId: string; text: string; why: string; fix: string; tsId?: string };

/** The hours checks across the whole team, worst first. */
export function hoursWatch(db: FleetDB, now: number): HoursFinding[] {
  const out: HoursFinding[] = [];
  const today = dayOf(now);
  const name = (id: string) => db.crew.find((c) => c.id === id)?.name ?? "Someone";
  const jobName = (id?: string) => {
    const j = db.jobs.find((x) => x.id === id);
    return j ? `${j.title}${j.customer ? `, ${j.customer}` : ""}` : "no job";
  };
  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const ts = db.timesheets;
  const active = db.crew.filter((c) => c.status === "active");

  for (const t of ts.filter((x) => missingClockOut(x, now)).sort((a, b) => b.date.localeCompare(a.date))) {
    if (t.ask)
      out.push({ key: `ask|${t.id}`, level: "action", crewId: t.crewId, tsId: t.id, text: `${name(t.crewId)} forgot to clock out on ${day(t.date)} and says they finished at ${ukHm(t.ask.out)}`, why: "A shift with no clock-out counts as 0 hours, so they won't be paid for it until it's fixed.", fix: "Approve their time if it looks right, or put in the right finish time." });
    else
      out.push({ key: `forgot|${t.id}`, level: "warning", crewId: t.crewId, tsId: t.id, text: `${name(t.crewId)} never clocked out on ${day(t.date)} (${jobName(t.jobId)}, in at ${ukHm(t.clockIn)})`, why: "A shift with no clock-out counts as 0 hours until it's fixed.", fix: "Ask what time they finished and put it in, or they can text \"finished at 4:30\" on WhatsApp." });
  }
  for (const t of ts.filter((x) => !x.clockOut && x.date === today)) {
    const h = shiftHours(t, now);
    if ((now >= ukAt(today, LATE_ON_CLOCK) && Date.parse(t.clockIn) < ukAt(today, LATE_ON_CLOCK)) || h >= LONG_SHIFT)
      out.push({ key: `late|${t.id}`, level: "warning", crewId: t.crewId, tsId: t.id, text: `${name(t.crewId)} is still clocked in (since ${ukHm(t.clockIn)}, ${h.toFixed(1)} h)`, why: "Most likely they forgot to clock out, and the hours keep counting until they do.", fix: "Clock them out at the time they finished." });
  }
  const mon = mondayOf(today);
  for (const c of active) {
    const mine = ts.filter((t) => t.crewId === c.id);
    const week = mine.filter((t) => t.date >= mon && t.date <= today).reduce((s, t) => s + shiftHours(t, now), 0);
    if (week > WEEK_LIMIT)
      out.push({ key: `week|${c.id}|${mon}`, level: "warning", crewId: c.id, text: `${c.name} has worked ${week.toFixed(1)} hours this week`, why: `The legal limit is ${WEEK_LIMIT} hours a week on average, unless they've opted out in writing.`, fix: "Check they've signed an opt-out, or give them time off to bring the average down." });
    // 7 days in a row ending today, or ending yesterday (so a Mon–Sun run still shows on the Monday)
    const worked = new Set(mine.filter((t) => shiftHours(t, now) > 0).map((t) => t.date));
    const run7 = (end: string) => Array.from({ length: 7 }, (_, i) => addDays(end, -i)).every((d) => worked.has(d));
    const end7 = run7(today) ? today : run7(addDays(today, -1)) ? addDays(today, -1) : null;
    if (end7)
      out.push({ key: `rest7|${c.id}|${end7}`, level: "warning", crewId: c.id, text: `${c.name} has worked 7 days in a row`, why: "Workers need at least 24 hours off every week.", fix: "Give them a day off." });
    const done = mine.filter((t) => t.clockOut && t.date >= addDays(today, -7)).sort((a, b) => a.clockIn.localeCompare(b.clockIn));
    for (let i = 1; i < done.length; i++) {
      const gap = (Date.parse(done[i].clockIn) - Date.parse(done[i - 1].clockOut!)) / HOUR;
      if (done[i].date !== done[i - 1].date && gap > 0 && gap < REST_HOURS)
        out.push({ key: `rest|${done[i].id}`, level: "info", crewId: c.id, tsId: done[i].id, text: `${c.name} had only ${gap.toFixed(1)} hours off before ${day(done[i].date)}`, why: `The rule is ${REST_HOURS} hours' rest between working days.`, fix: "Check the times are right; if they are, plan a later start next time." });
    }
    for (const t of mine.filter((x) => x.clockOut && x.date >= mon && shiftHours(x, now) >= LONG_SHIFT))
      out.push({ key: `long|${t.id}`, level: "info", crewId: c.id, tsId: t.id, text: `${c.name} did a ${shiftHours(t, now).toFixed(1)}-hour shift on ${day(t.date)}`, why: "Very long shifts are often a mistake on the clock-out time.", fix: "Check the times are right; fix them if not." });
  }
  for (const t of ts.filter((x) => x.date === today && x.jobId)) {
    const j = db.jobs.find((x) => x.id === t.jobId);
    if (j && j.crewIds.length && !j.crewIds.includes(t.crewId))
      out.push({ key: `offjob|${t.id}`, level: "info", crewId: t.crewId, tsId: t.id, text: `${name(t.crewId)} clocked on to ${jobName(j.id)} but isn't named on that job`, why: "Their hours will count against a job they weren't booked on.", fix: "Add them to the job if that's right, or move their timesheet to the right job." });
  }
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
  if (now >= ukAt(today, START_BY) && dow >= 1 && dow <= 5) {
    for (const j of db.jobs.filter((x) => liveOn(x, today))) {
      for (const cid of j.crewIds) {
        if (!active.some((c) => c.id === cid)) continue;
        if (!ts.some((t) => t.crewId === cid && t.date === today))
          out.push({ key: `noshow|${cid}|${today}`, level: "info", crewId: cid, text: `${name(cid)} is on ${jobName(j.id)} today but hasn't clocked in`, why: "Either they're not there, or they forgot to clock in (and won't be paid for the time).", fix: "Give them a ring, or clock them in at the time they started." });
      }
    }
  }
  const order = { warning: 0, action: 1, info: 2 } as const;
  const seen = new Set<string>();
  return out.filter((f) => (seen.has(f.key) ? false : (seen.add(f.key), true))).sort((a, b) => order[a.level] - order[b.level]);
}
