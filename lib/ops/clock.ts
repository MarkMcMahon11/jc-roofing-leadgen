// Changing timesheets: clock in/out (WhatsApp or the office), "I finished at …" asks, office fixes and Money watch answers.
// Draft mutators like lib/ops/actions.ts: they throw a plain-English Error when something isn't allowed, so the caller
// (dashboard button or WhatsApp reply) can show it.

import { log } from "./actions";
import { fmtDay, uid } from "./format";
import { dayOf, MAX_SHIFT_HOURS, openShift, overlapsShift, ukHm } from "./hours";
import type { FleetDB, MoneyCheck, Timesheet } from "./types";

const HOUR = 3_600_000;
const nameOf = (d: FleetDB, id: string) => d.crew.find((c) => c.id === id)?.name ?? "Someone";
const jobOf = (d: FleetDB, id?: string) => d.jobs.find((j) => j.id === id);

/** Clock someone in. `at` defaults to now; the office can put in an earlier time today. */
export function clockIn(d: FleetDB, p: { crewId: string; jobId?: string; at?: string; by: Timesheet["by"]; now: number }): Timesheet {
  const c = d.crew.find((x) => x.id === p.crewId);
  if (!c) throw new Error("That team member doesn't exist.");
  if (c.status !== "active") throw new Error(`${c.name} is marked as having left.`);
  if (p.jobId && !jobOf(d, p.jobId)) throw new Error("That job doesn't exist.");
  const at = p.at ?? new Date(p.now).toISOString();
  const t = Date.parse(at);
  if (!Number.isFinite(t)) throw new Error("That time isn't valid.");
  if (t > p.now + 5 * 60_000) throw new Error("You can't clock in for a time that hasn't happened yet.");
  if (dayOf(t) !== dayOf(p.now)) throw new Error("Clock-ins are for today. Add an earlier day's shift with Add a shift.");
  const open = openShift(d, p.crewId, p.now);
  if (open) throw new Error(`${c.name} is already clocked in (since ${ukHm(open.clockIn)}).`);
  const clash = overlapsShift(d, p.crewId, at, undefined, p.now);
  if (clash) throw new Error(`That overlaps ${c.name}'s shift from ${ukHm(clash.clockIn)}.`);
  const ts: Timesheet = { id: uid("t"), crewId: p.crewId, ...(p.jobId ? { jobId: p.jobId } : {}), date: dayOf(t), clockIn: at, ...(c.dayRate ? { rate: c.dayRate } : {}), by: p.by };
  d.timesheets.push(ts);
  const j = jobOf(d, p.jobId);
  log(d, "hours", `${c.name} clocked in at ${ukHm(at)}${j ? ` on ${j.title}${j.customer ? ` (${j.customer})` : ""}` : ""}${p.by === "whatsapp" ? " (WhatsApp)" : ""}`, "/admin/timesheets");
  return ts;
}

/** Clock someone out of today's shift. */
export function clockOut(d: FleetDB, p: { crewId: string; at?: string; by: Timesheet["by"]; now: number }): Timesheet {
  const open = openShift(d, p.crewId, p.now);
  if (!open) throw new Error(`${nameOf(d, p.crewId)} isn't clocked in today.`);
  const at = p.at ?? new Date(p.now).toISOString();
  const t = Date.parse(at);
  if (!Number.isFinite(t) || t <= Date.parse(open.clockIn)) throw new Error(`The finish time must be after they clocked in (${ukHm(open.clockIn)}).`);
  if (t > p.now + 5 * 60_000) throw new Error("You can't clock out for a time that hasn't happened yet.");
  if (t - Date.parse(open.clockIn) > 24 * HOUR) throw new Error("A shift can't be longer than 24 hours.");
  open.clockOut = at;
  if (p.by === "office") open.changes = [...(open.changes ?? []), { at: new Date(p.now).toISOString(), what: `Clocked out by the office at ${ukHm(at)}` }].slice(-30);
  log(d, "hours", `${nameOf(d, p.crewId)} clocked out at ${ukHm(at)}${p.by === "whatsapp" ? " (WhatsApp)" : ""}`, "/admin/timesheets");
  return open;
}

/** The worker forgot to clock out on an earlier day and says when they finished: saved as an ask for the owner to approve. */
export function askClockOut(d: FleetDB, p: { tsId: string; out: string; now: number }): Timesheet {
  const ts = d.timesheets.find((x) => x.id === p.tsId);
  if (!ts) throw new Error("That shift doesn't exist.");
  if (ts.clockOut) throw new Error("That shift already has a finish time.");
  const t = Date.parse(p.out);
  if (!Number.isFinite(t) || t <= Date.parse(ts.clockIn) || t - Date.parse(ts.clockIn) > MAX_SHIFT_HOURS * HOUR) throw new Error(`That finish time doesn't fit a shift that started at ${ukHm(ts.clockIn)}.`);
  const clash = overlapsShift(d, ts.crewId, ts.clockIn, p.out, p.now, ts.id);
  if (clash) throw new Error(`That runs into another shift that day from ${ukHm(clash.clockIn)}. Ask the office to fix it.`);
  ts.ask = { out: p.out, at: new Date(p.now).toISOString() };
  log(d, "hours", `${nameOf(d, ts.crewId)} says they finished at ${ukHm(p.out)} on ${fmtDay(ts.date)} (waiting for you to approve)`, "/admin/timesheets");
  return ts;
}

/** The owner approves the worker's "I finished at …". */
export function approveAsk(d: FleetDB, p: { tsId: string; now: number }) {
  const ts = d.timesheets.find((x) => x.id === p.tsId);
  if (!ts?.ask) throw new Error("There's nothing waiting to approve on that shift.");
  // the office may have added another shift since they asked: never pay the same hours twice
  const clash = overlapsShift(d, ts.crewId, ts.clockIn, ts.ask.out, p.now, ts.id);
  if (clash) throw new Error(`${ukHm(ts.ask.out)} runs into their other shift from ${ukHm(clash.clockIn)}. Use Change it to put in the right finish time.`);
  ts.clockOut = ts.ask.out;
  ts.changes = [...(ts.changes ?? []), { at: new Date(p.now).toISOString(), what: `Finish time ${ukHm(ts.ask.out)} approved (they forgot to clock out)` }].slice(-30);
  delete ts.ask;
  log(d, "hours", `Approved ${nameOf(d, ts.crewId)}'s finish time for ${fmtDay(ts.date)}`, "/admin/timesheets");
}

/** The office adds a whole shift (for an earlier day) or fixes one: times are UK clock times on the shift's day. */
export function saveShift(d: FleetDB, p: { id?: string; crewId: string; jobId?: string; inIso: string; outIso?: string; now: number; reason?: string }): Timesheet {
  const c = d.crew.find((x) => x.id === p.crewId);
  if (!c) throw new Error("That team member doesn't exist.");
  if (p.jobId && !jobOf(d, p.jobId)) throw new Error("That job doesn't exist.");
  const a = Date.parse(p.inIso);
  const b = p.outIso ? Date.parse(p.outIso) : undefined;
  if (!Number.isFinite(a)) throw new Error("The start time isn't valid.");
  if (a > p.now + 5 * 60_000) throw new Error("That shift starts in the future.");
  if (b !== undefined && (!Number.isFinite(b) || b <= a)) throw new Error("The finish time must be after the start time.");
  if (b !== undefined && b - a > 24 * HOUR) throw new Error("A shift can't be longer than 24 hours.");
  if (b !== undefined && b > p.now + 5 * 60_000) throw new Error("That shift finishes in the future.");
  if (b === undefined && dayOf(a) !== dayOf(p.now)) throw new Error("A shift on an earlier day needs a finish time.");
  const clash = overlapsShift(d, p.crewId, p.inIso, p.outIso, p.now, p.id);
  if (clash) throw new Error(`That overlaps ${c.name}'s shift on ${clash.date} from ${ukHm(clash.clockIn)}.`);
  const stamp = new Date(p.now).toISOString();
  if (p.id) {
    const ts = d.timesheets.find((x) => x.id === p.id);
    if (!ts) throw new Error("That shift doesn't exist.");
    const was = `${ukHm(ts.clockIn)}–${ts.clockOut ? ukHm(ts.clockOut) : "?"}`;
    if (ts.crewId !== p.crewId) {
      // moved to someone else: it's paid at their rate, not the first person's
      if (c.dayRate) ts.rate = c.dayRate;
      else delete ts.rate;
    }
    ts.crewId = p.crewId;
    if (p.jobId) ts.jobId = p.jobId;
    else delete ts.jobId;
    ts.date = dayOf(a);
    ts.clockIn = p.inIso;
    if (p.outIso) ts.clockOut = p.outIso;
    else delete ts.clockOut;
    delete ts.ask;
    ts.changes = [...(ts.changes ?? []), { at: stamp, what: `Changed from ${was} to ${ukHm(p.inIso)}–${p.outIso ? ukHm(p.outIso) : "?"}${p.reason ? ` (${p.reason.slice(0, 80)})` : ""}` }].slice(-30);
    log(d, "hours", `Timesheet changed: ${c.name}, ${fmtDay(ts.date)}`, "/admin/timesheets");
    return ts;
  }
  const ts: Timesheet = { id: uid("t"), crewId: p.crewId, ...(p.jobId ? { jobId: p.jobId } : {}), date: dayOf(a), clockIn: p.inIso, ...(p.outIso ? { clockOut: p.outIso } : {}), ...(c.dayRate ? { rate: c.dayRate } : {}), by: "office", changes: [{ at: stamp, what: `Added by the office${p.reason ? ` (${p.reason.slice(0, 80)})` : ""}` }] };
  d.timesheets.push(ts);
  log(d, "hours", `Shift added: ${c.name}, ${fmtDay(ts.date)} ${ukHm(p.inIso)}–${p.outIso ? ukHm(p.outIso) : "?"}`, "/admin/timesheets");
  return ts;
}

export function deleteShift(d: FleetDB, id: string) {
  const i = d.timesheets.findIndex((x) => x.id === id);
  if (i < 0) return;
  const ts = d.timesheets[i];
  d.timesheets.splice(i, 1);
  log(d, "hours", `Timesheet deleted: ${nameOf(d, ts.crewId)}, ${fmtDay(ts.date)} ${ukHm(ts.clockIn)}`, "/admin/timesheets");
}

/** The owner's answer to a Money watch finding. `verdict: null` puts it back on the list. */
export function checkFinding(d: FleetDB, p: { key: string; verdict: MoneyCheck["verdict"] | null; title: string; now: number; note?: string }) {
  const i = d.moneyChecks.findIndex((x) => x.key === p.key);
  if (p.verdict === null) {
    if (i >= 0) d.moneyChecks.splice(i, 1);
    return;
  }
  const rec: MoneyCheck = { id: i >= 0 ? d.moneyChecks[i].id : uid("mc"), key: p.key.slice(0, 160), verdict: p.verdict, at: new Date(p.now).toISOString(), ...(p.note ? { note: p.note.slice(0, 300) } : {}) };
  if (i >= 0) d.moneyChecks[i] = rec;
  else d.moneyChecks.push(rec);
  log(d, "money", `Money watch: ${p.verdict === "ok" ? "checked and fine" : "to look into"}: ${p.title.slice(0, 200)}`, "/admin/money-watch");
}
