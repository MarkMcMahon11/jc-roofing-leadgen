// Demo only: the sample timesheets stop on the day the demo data was made, so the hours pages would show an empty
// week. This fills working days (Mon–Sat) from the last sample shift up to yesterday for the crew on on-site jobs,
// with steady, repeatable times (same every read). Never runs for a real company's data; never touches today.
import type { Db } from "../types";
import { ymd } from "../format";
import { addDays, ukTimeToIso } from "./clock";

const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const hm = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

export function topUpDemoShifts(db: Db, now: number): number {
  const today = ymd(now);
  let added = 0;
  for (const org of db.orgs.filter((o) => o.kind === "roofer")) {
    const mine = db.timesheets.filter((t) => t.rooferId === org.id);
    const last = mine.reduce((m, t) => (t.date > m ? t.date : m), "");
    if (!last) continue; // no sample hours for this company: leave it alone
    const taken = new Set(mine.map((t) => `${t.workerId}|${t.date}`));
    const active = new Set(db.workers.filter((w) => w.rooferId === org.id && w.active).map((w) => w.id));
    let from = last < addDays(today, -14) ? addDays(today, -14) : addDays(last, 1);
    if (db.shiftsFilledTo && db.shiftsFilledTo >= from) from = addDays(db.shiftsFilledTo, 1);
    for (let d = from; d < today; d = addDays(d, 1)) {
      if (new Date(`${d}T12:00:00Z`).getUTCDay() === 0) continue; // Sundays off
      for (const j of db.jobs.filter((x) => x.rooferId === org.id && x.status === "in_progress" && (!x.startDate || x.startDate <= d))) {
        for (const w of j.crewIds) {
          if (!active.has(w) || taken.has(`${w}|${d}`)) continue; // one site a day
          const h = hash(`${w}|${d}`);
          const start = 7 * 60 + 25 + (h % 50); // 07:25–08:14
          const end = Math.min(start + 8 * 60 + ((h >>> 6) % 90), 19 * 60); // 8–9.5 hours, by 7pm
          const a = ukTimeToIso(d, hm(start)), b = ukTimeToIso(d, hm(end));
          if (!a || !b) continue;
          db.timesheets.push({ id: `tdemo-${w}-${d}`, rooferId: org.id, workerId: w, jobId: j.id, date: d, clockIn: a, clockOut: b });
          taken.add(`${w}|${d}`);
          added++;
        }
      }
    }
  }
  db.shiftsFilledTo = addDays(today, -1);
  return added;
}
