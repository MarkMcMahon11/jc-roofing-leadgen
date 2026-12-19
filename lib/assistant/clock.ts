// Clocking in and out on WhatsApp. Plain commands, handled without the AI so they're instant and never misread:
//   "in" / "in 2"           clock in (to their job today, or the numbered one when they're on more than one)
//   "out"                   clock out now
//   "finished at 4:30"      clock out at that time today, or fix a forgotten clock-out (waits for the owner to approve)
//   "hours" / "my hours"    their own hours today, this week and last week (hours only: pay is for the owner)
// Every change goes through the same checked write as the dashboard.

import { addDays, fmtDay } from "@/lib/ops/format";
import { askClockOut, clockIn, clockOut } from "@/lib/ops/clock";
import { crewHours, dayOf, jobsToClock, missingClockOut, openShift, ukHm, ukTimeToIso } from "@/lib/ops/hours";
import type { CrewMember } from "@/lib/ops/types";
import { applyFleet } from "./apply";
import type { Ctx } from "./ctx";

const IN = /^\s*(in|clock(ing|ed)? in|on site|starting( work)?|started( work)?|here)\s*(\d)?\s*[.!]?\s*$/i;
const OUT = /^\s*(out|clock(ing|ed)? out|done for (the|today)( day)?|finished( for (the|today)( day)?)?|knocking off|home time)\s*[.!]?\s*$/i;
// whole-message only, so "fell off the ladder, stopped at 2" or "left site at 11, van broke down" go to the safety/van rules instead
const FINISHED_AT = /^\s*(?:i\s+)?(?:finish(?:ed)?\s+(?:at\s+)?|(?:clock(?:ed)?\s+out|left(?:\s+site)?|stopped|done)\s+at\s+)(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*[.!]?\s*$/i;
const HOURS = /^\s*(?:my\s+)?hours\??\s*$|^\s*how many hours (?:have|did) i\b[^?]*\??\s*$/i;

const h1 = (n: number) => `${n.toLocaleString("en-GB", { maximumFractionDigits: 1 })} h`;

/** "4:30" → "16:30". With no am/pm, a time before 7, or one that isn't after they clocked in ("finished at 7" after an 07:30 start), is the afternoon/evening. */
export function parseFinish(hh: string, mm: string | undefined, ampm: string | undefined, startedHm?: string): string | null {
  let h = Number(hh);
  const m = Number(mm ?? "0");
  if (!Number.isInteger(h) || !Number.isInteger(m) || h > 23 || m > 59) return null;
  if (ampm?.toLowerCase() === "pm" && h < 12) h += 12;
  else if (ampm?.toLowerCase() === "am" && h === 12) h = 0;
  else if (!ampm && h < 12 && (h < 7 || (startedHm && `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}` <= startedHm))) h += 12;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Handle a clock command. Returns the reply, or null if the message isn't one. */
export async function clockCommand(ctx: Ctx, crew: CrewMember, text: string, now = Date.now()): Promise<string | null> {
  const t = text.trim();
  if (t.length > 60) return null;
  const db = ctx.fleet;
  const today = dayOf(now);

  if (HOURS.test(t)) {
    const h = crewHours(db, crew.id, now);
    if (!h) return null;
    const open = h.open ? `You're on the clock since ${ukHm(h.open.clockIn)}. ` : "";
    const forgot = h.forgotten.length ? ` ${h.forgotten.length} day${h.forgotten.length === 1 ? "" : "s"} with no clock-out (counted as 0 until fixed): text "finished at 4:30" with the time you finished.` : "";
    return `${open}Today ${h1(h.today.hours)} · this week ${h1(h.week.hours)} (${h.week.days} day${h.week.days === 1 ? "" : "s"}) · last week ${h1(h.lastWeek.hours)}.${forgot}`;
  }

  const inM = IN.exec(t);
  if (inM) {
    const open = openShift(db, crew.id, now);
    if (open) return `You're already clocked in since ${ukHm(open.clockIn)}. Text "out" when you finish.`;
    const jobs = jobsToClock(db, crew.id, now);
    const mine = jobs.filter((j) => j.mine);
    const pick = inM[5] ? Number(inM[5]) : undefined;
    let jobId: string | undefined;
    if (pick !== undefined) {
      const list = mine.length ? mine : jobs;
      if (pick < 1 || pick > list.length) return `There's no job ${pick}. ${list.length ? list.map((j, i) => `"in ${i + 1}" ${j.title}${j.customer ? `, ${j.customer}` : ""}`).join(" · ") : "Text \"in\" to clock in."}`;
      jobId = list[pick - 1].id;
    } else if (mine.length === 1) jobId = mine[0].id;
    else if (mine.length > 1) return `You're on ${mine.length} jobs today. Reply ${mine.map((j, i) => `"in ${i + 1}" for ${j.title}${j.customer ? ` (${j.customer})` : ""}`).join(", or ")}.`;
    const res = await applyFleet((d) => { clockIn(d, { crewId: crew.id, jobId, by: "whatsapp", now }); });
    if (!res.ok) return `I couldn't clock you in: ${res.error}`;
    const j = db.jobs.find((x) => x.id === jobId);
    return `Clocked in at ${ukHm(new Date(now).toISOString())}${j ? ` on ${j.title}${j.customer ? ` (${j.customer})` : ""}` : " (no job named for you today, so Cairn will see it as yard/other work)"}. Text "out" when you finish.`;
  }

  if (OUT.test(t)) {
    const open = openShift(db, crew.id, now);
    if (!open) {
      const forgot = db.timesheets.find((x) => x.crewId === crew.id && missingClockOut(x, now));
      return forgot ? `You're not clocked in today. If you forgot to clock out on ${fmtDay(forgot.date)}, text "finished at" and the time, e.g. "finished at 4:30".` : "You're not clocked in today, so there's nothing to clock out of.";
    }
    const res = await applyFleet((d) => { clockOut(d, { crewId: crew.id, by: "whatsapp", now }); });
    if (!res.ok) return `I couldn't clock you out: ${res.error}`;
    const hours = (now - Date.parse(open.clockIn)) / 3_600_000;
    return `Clocked out at ${ukHm(new Date(now).toISOString())}. ${h1(Math.round(hours * 10) / 10)} today. Cheers!`;
  }

  const fin = FINISHED_AT.exec(t);
  if (fin) {
    const open = openShift(db, crew.id, now);
    // the most recent day they forgot to clock out (yesterday's shift is the usual one)
    const forgot = open ? undefined : db.timesheets.filter((x) => x.crewId === crew.id && missingClockOut(x, now) && x.date >= addDays(today, -14)).sort((a, b) => b.date.localeCompare(a.date))[0];
    const started = open ?? forgot;
    const hm = parseFinish(fin[1], fin[2], fin[3], started ? ukHm(started.clockIn) : undefined);
    if (!hm) return "I didn't understand that time. Try \"finished at 16:30\".";
    if (open) {
      const at = ukTimeToIso(today, hm);
      const res = await applyFleet((d) => { clockOut(d, { crewId: crew.id, at: at ?? undefined, by: "whatsapp", now }); });
      return res.ok ? `Clocked out at ${hm}.` : `I couldn't clock you out: ${res.error}`;
    }
    if (!forgot) return "You don't have a shift waiting for a finish time.";
    const out = ukTimeToIso(forgot.date, hm);
    if (!out) return "I didn't understand that time. Try \"finished at 16:30\".";
    const res = await applyFleet((d) => { askClockOut(d, { tsId: forgot.id, out, now }); });
    return res.ok ? `Thanks. I've asked Cairn to approve ${hm} as your finish time on ${fmtDay(forgot.date)}.` : `I couldn't save that: ${res.error}`;
  }
  return null;
}
