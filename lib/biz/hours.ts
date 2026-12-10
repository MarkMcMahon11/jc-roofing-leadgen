// The hours assistant: organises every worker's clock-ins into plain numbers (today, week, month, tax year — hours
// and their own pay) and watches the whole team's timesheets for the owner. Rules only, no guessing: forgotten
// clock-outs (with the worker's own "I finished at…" waiting for approval), still on the clock late, very long
// shifts, over 48 hours in a week, no day off in 7, too little rest between shifts, clocked on to a job they aren't
// named on, and named crew not clocked in by mid-morning. Pure functions (no I/O), so they're tested.
import type { Db, Job, Timesheet, Worker } from "../types";
import { ymd } from "../format";
import { addDays, missingClockOut, mondayOf, shiftHours, shiftRate, ukHm, ukTimeToIso } from "./clock";
import { CIS_RATE } from "./money";

const HOUR = 3_600_000;
const ukAt = (d: string, hm: string) => Date.parse(ukTimeToIso(d, hm) ?? `${d}T${hm}:00Z`);
const r2 = (n: number) => Math.round(n * 100) / 100;
export const LONG_SHIFT = 10; // hours
export const WEEK_LIMIT = 48; // Working Time Regulations: 48 hours a week on average unless they've opted out
export const REST_HOURS = 11; // 11 hours' rest between working days
export const LATE_ON_CLOCK = "19:00"; // still clocked in after this (UK time) → probably forgot
export const START_BY = "09:30"; // named crew on a live job not clocked in by this → the owner hears

/** £ for some hours at a worker's day rate (8-hour day). Gross: before tax / NI, or before the CIS deduction. */
export const payFor = (w: Pick<Worker, "dayRate"> | undefined, hours: number) => (w ? r2((hours / 8) * w.dayRate) : 0);
/** £ for one shift, at the day rate it was worked (rounded to the penny, like a payslip line). */
export const shiftPay = (db: Db, t: Timesheet, now: number) => r2((shiftHours(t, now) / 8) * shiftRate(db, t));

/** UK tax year start (6 April) for a date. */
export function taxYearStart(d: string): string {
  const y = Number(d.slice(0, 4));
  return d >= `${y}-04-06` ? `${y}-04-06` : `${y - 1}-04-06`;
}

/** Jobs a worker can clock on to today: the ones they're named on first, then the company's other live jobs. */
export function jobsForWorker(db: Db, rooferId: string, workerId: string, now: number): (Job & { mine: boolean })[] {
  const today = ymd(now);
  return db.jobs
    .filter((j) => j.rooferId === rooferId && (j.status === "in_progress" || j.status === "booked"))
    .map((j) => ({ ...j, mine: j.crewIds.includes(workerId), live: j.status === "in_progress" || (!!j.startDate && j.startDate <= today) }))
    .sort((a, b) => Number(b.mine && b.live) - Number(a.mine && a.live) || Number(b.live) - Number(a.live) || Number(b.mine) - Number(a.mine) || (a.startDate ?? "9").localeCompare(b.startDate ?? "9"))
    .map(({ live: _live, ...j }) => j);
}

/** The one job to clock straight on to with a single tap, or null when they need to choose. */
export function autoJob(db: Db, rooferId: string, workerId: string, now: number): Job | null {
  const today = ymd(now);
  const mineToday = db.jobs.filter((j) => j.rooferId === rooferId && j.crewIds.includes(workerId) && (j.status === "in_progress" || (j.status === "booked" && !!j.startDate && j.startDate <= today)));
  return mineToday.length === 1 ? mineToday[0] : null;
}

export type Period = { hours: number; days: number; pay: number; shifts: number };
export type MyHours = {
  worker: Worker;
  open?: Timesheet;
  today: Period;
  week: Period & { from: string; perDay: { date: string; hours: number }[] };
  lastWeek: Period;
  month: Period & { from: string };
  taxYear: Period & { from: string };
  avgWeek: number; // average hours over the 4 full weeks before this one
  usualStart?: string; // typical clock-in time, last 4 weeks
  cis?: { rate: number; deductedYear: number; netYear: number }; // subcontractors: what's held back for HMRC
  forgotten: Timesheet[]; // earlier days never clocked out (counted as 0 until fixed)
  recent: Timesheet[]; // last 6 weeks, newest first
};

/** Everything about one worker's hours (and their own pay), organised for them. */
export function myHours(db: Db, rooferId: string, workerId: string, now: number): MyHours | null {
  const worker = db.workers.find((w) => w.id === workerId && w.rooferId === rooferId);
  if (!worker) return null;
  const today = ymd(now);
  const mine = db.timesheets.filter((t) => t.rooferId === rooferId && t.workerId === workerId);
  const period = (from: string, to: string): Period => {
    const ts = mine.filter((t) => t.date >= from && t.date <= to);
    const hours = ts.reduce((s, t) => s + shiftHours(t, now), 0);
    return { hours: r2(hours), days: new Set(ts.filter((t) => shiftHours(t, now) > 0).map((t) => t.date)).size, pay: r2(ts.reduce((s, t) => s + shiftPay(db, t, now), 0)), shifts: ts.length };
  };
  const mon = mondayOf(today);
  const perDay = Array.from({ length: 7 }, (_, i) => addDays(mon, i)).map((date) => ({ date, hours: r2(mine.filter((t) => t.date === date).reduce((s, t) => s + shiftHours(t, now), 0)) }));
  const monthFrom = `${today.slice(0, 7)}-01`;
  const tyFrom = taxYearStart(today);
  const prev4 = [1, 2, 3, 4].map((k) => period(addDays(mon, -7 * k), addDays(mon, -7 * k + 6)).hours);
  const starts = mine.filter((t) => t.date >= addDays(today, -28)).map((t) => ukHm(t.clockIn)).sort();
  const taxYear = { ...period(tyFrom, today), from: tyFrom };
  const rate = worker.kind === "subcontractor" ? CIS_RATE[worker.cis?.status ?? "net30"] : undefined;
  const worked = prev4.filter((x) => x > 0);
  const deducted = rate === undefined ? 0 : r2(mine.filter((t) => t.date >= tyFrom && t.date <= today).reduce((s, t) => s + r2(shiftPay(db, t, now) * rate), 0)); // per shift, same as the download
  return {
    worker,
    open: mine.find((t) => !t.clockOut && t.date === today),
    today: period(today, today),
    week: { ...period(mon, addDays(mon, 6)), from: mon, perDay },
    lastWeek: period(addDays(mon, -7), addDays(mon, -1)),
    month: { ...period(monthFrom, today), from: monthFrom },
    taxYear,
    avgWeek: worked.length ? r2(worked.reduce((s, x) => s + x, 0) / worked.length) : 0, // weeks they actually worked (new starters too)
    usualStart: starts.length >= 3 ? starts[Math.floor(starts.length / 2)] : undefined,
    ...(rate !== undefined ? { cis: { rate, deductedYear: deducted, netYear: r2(taxYear.pay - deducted) } } : {}),
    forgotten: mine.filter((t) => missingClockOut(t, now)).sort((a, b) => b.date.localeCompare(a.date)),
    recent: mine.filter((t) => t.date >= addDays(today, -42)).sort((a, b) => b.clockIn.localeCompare(a.clockIn)),
  };
}

/** A worker's own hours and pay as a spreadsheet (for a mortgage, tax return, benefits or their own records). */
export function myHoursCsv(db: Db, rooferId: string, workerId: string, now: number): string {
  const w = db.workers.find((x) => x.id === workerId && x.rooferId === rooferId);
  if (!w) return "";
  const rate = w.kind === "subcontractor" ? CIS_RATE[w.cis?.status ?? "net30"] : undefined;
  const esc = (v: string | number) => { const s = String(v); const f = /^[=+\-@\t\r]/.test(s); return /[",\n\r\t]/.test(s) || f ? `"${(f ? "'" : "") + s.replace(/"/g, '""')}"` : s; };
  const head = ["Date", "Job", "Clock in", "Clock out", "Hours", "Pay before deductions (£)", ...(rate !== undefined ? ["CIS deducted (£)", "Net (£)"] : []), "Changed by office"];
  const rows = db.timesheets.filter((t) => t.rooferId === rooferId && t.workerId === workerId).sort((a, b) => a.clockIn.localeCompare(b.clockIn)).map((t) => {
    const h = shiftHours(t, now), pay = shiftPay(db, t, now);
    return [t.date, db.jobs.find((j) => j.id === t.jobId)?.ref ?? "", ukHm(t.clockIn), t.clockOut ? ukHm(t.clockOut) : "not clocked out", h.toFixed(2), pay.toFixed(2),
      ...(rate !== undefined ? [r2(pay * rate).toFixed(2), r2(pay - r2(pay * rate)).toFixed(2)] : []), (t.changes ?? []).map((c) => c.what).join("; ")];
  });
  return [head, ...rows].map((r) => r.map(esc).join(",")).join("\n") + "\n";
}

export type HoursFinding = { key: string; level: "warning" | "action" | "info"; workerId: string; text: string; tsId?: string };

/** The hours assistant's checks across the whole team, worst first. */
export function hoursWatch(db: Db, rooferId: string, now: number): HoursFinding[] {
  const out: HoursFinding[] = [];
  const today = ymd(now);
  const name = (id: string) => db.workers.find((w) => w.id === id)?.name ?? "Someone";
  const ref = (id: string) => db.jobs.find((j) => j.id === id)?.ref ?? "a job";
  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const ts = db.timesheets.filter((t) => t.rooferId === rooferId);
  const active = db.workers.filter((w) => w.rooferId === rooferId && w.active);

  for (const t of ts.filter((x) => missingClockOut(x, now)).sort((a, b) => b.date.localeCompare(a.date))) {
    if (t.ask) out.push({ key: `ask|${t.id}`, level: "action", workerId: t.workerId, tsId: t.id, text: `${name(t.workerId)} forgot to clock out on ${day(t.date)} (${ref(t.jobId)}) and says they finished at ${ukHm(t.ask.out)} — approve it or change it` });
    else out.push({ key: `forgot|${t.id}`, level: "warning", workerId: t.workerId, tsId: t.id, text: `${name(t.workerId)} never clocked out on ${day(t.date)} (${ref(t.jobId)}, in at ${ukHm(t.clockIn)}) — counts as 0 hours until it's fixed` });
  }
  for (const t of ts.filter((x) => !x.clockOut && x.date === today)) {
    const h = shiftHours(t, now);
    if ((now >= ukAt(today, LATE_ON_CLOCK) && Date.parse(t.clockIn) < ukAt(today, LATE_ON_CLOCK)) || h >= LONG_SHIFT) /* a planned evening start isn't "forgot" */ out.push({ key: `late|${t.id}`, level: "warning", workerId: t.workerId, tsId: t.id, text: `${name(t.workerId)} is still clocked in (${ref(t.jobId)}, since ${ukHm(t.clockIn)}, ${h.toFixed(1)} h) — forgot to clock out?` });
  }
  const mon = mondayOf(today);
  for (const w of active) {
    const mine = ts.filter((t) => t.workerId === w.id);
    const week = mine.filter((t) => t.date >= mon && t.date <= today).reduce((s, t) => s + shiftHours(t, now), 0);
    if (week > WEEK_LIMIT) out.push({ key: `week|${w.id}|${mon}`, level: "warning", workerId: w.id, text: `${w.name} has worked ${week.toFixed(1)} hours this week — over ${WEEK_LIMIT} (the legal average limit unless they've opted out in writing)` });
    const last7 = new Set(mine.filter((t) => t.date > addDays(today, -7) && t.date <= today && shiftHours(t, now) > 0).map((t) => t.date));
    if (last7.size >= 7) out.push({ key: `rest7|${w.id}|${today}`, level: "warning", workerId: w.id, text: `${w.name} has worked 7 days in a row — they need a day off (24 hours' rest every week)` });
    const done = mine.filter((t) => t.clockOut && t.date >= addDays(today, -7)).sort((a, b) => a.clockIn.localeCompare(b.clockIn));
    for (let i = 1; i < done.length; i++) {
      const gap = (Date.parse(done[i].clockIn) - Date.parse(done[i - 1].clockOut!)) / HOUR;
      if (done[i].date !== done[i - 1].date && gap > 0 && gap < REST_HOURS) out.push({ key: `rest|${done[i].id}`, level: "info", workerId: w.id, tsId: done[i].id, text: `${w.name} had only ${gap.toFixed(1)} hours off before ${day(done[i].date)} — the rule is ${REST_HOURS} hours between shifts` });
    }
    for (const t of mine.filter((x) => x.clockOut && x.date >= mon && shiftHours(x, now) >= LONG_SHIFT)) out.push({ key: `long|${t.id}`, level: "info", workerId: w.id, tsId: t.id, text: `${w.name} did a ${shiftHours(t, now).toFixed(1)}-hour shift on ${day(t.date)} (${ref(t.jobId)}) — check it's right` });
  }
  for (const t of ts.filter((x) => x.date === today)) {
    const j = db.jobs.find((x) => x.id === t.jobId);
    if (j && j.crewIds.length && !j.crewIds.includes(t.workerId)) out.push({ key: `offjob|${t.id}`, level: "info", workerId: t.workerId, tsId: t.id, text: `${name(t.workerId)} clocked on to ${j.ref} but isn't named on that job — move them on the Crew page if that's right` });
  }
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
  if (now >= ukAt(today, START_BY) && dow >= 1 && dow <= 5) { // weekdays only
    for (const j of db.jobs.filter((x) => x.rooferId === rooferId && x.status === "in_progress")) {
      for (const wid of j.crewIds) {
        if (!active.some((w) => w.id === wid)) continue;
        if (!ts.some((t) => t.workerId === wid && t.date === today)) out.push({ key: `noshow|${wid}|${today}`, level: "info", workerId: wid, text: `${name(wid)} is on ${j.ref} today but hasn't clocked in yet` });
      }
    }
  }
  const order = { warning: 0, action: 1, info: 2 } as const;
  const seen = new Set<string>();
  return out.filter((f) => (seen.has(f.key) ? false : (seen.add(f.key), true))).sort((a, b) => order[a.level] - order[b.level]);
}

/** What the worker's one-tap clock needs (see components/biz/time/MyShift). */
export function myShiftProps(db: Db, rooferId: string, workerId: string, now: number) {
  const today = ymd(now);
  const mine = db.timesheets.filter((t) => t.rooferId === rooferId && t.workerId === workerId && t.date === today);
  const open = mine.find((t) => !t.clockOut);
  const ref = (id: string) => db.jobs.find((j) => j.id === id);
  const who = (j: Job) => db.customers.find((c) => c.id === j.customerId)?.name ?? j.town;
  return {
    open: open ? { since: open.clockIn, job: `${ref(open.jobId)?.ref ?? "Job"} · ${ref(open.jobId)?.title ?? ""}` } : undefined,
    jobs: jobsForWorker(db, rooferId, workerId, now).map((j) => ({ id: j.id, label: `${j.ref} · ${j.title} · ${who(j)}`, mine: j.mine })),
    auto: autoJob(db, rooferId, workerId, now)?.id ?? null,
    todayBefore: r2(mine.filter((t) => t.clockOut).reduce((s, t) => s + shiftHours(t, now), 0)),
  };
}
