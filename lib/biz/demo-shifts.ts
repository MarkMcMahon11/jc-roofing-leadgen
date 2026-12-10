// Demo only: the sample timesheets stop on the day the demo data was made, so the hours pages would show an empty
// week. This fills working days (Mon–Fri) from the last sample shift up to yesterday for the crew on on-site jobs,
// with steady, repeatable times (same every read, fixed ids). Never runs for a real company's data; never touches today.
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
    if (!mine.length) continue; // no sample hours for this company: leave it alone
    const taken = new Set(mine.map((t) => `${t.workerId}|${t.date}`));
    const active = new Set(db.workers.filter((w) => w.rooferId === org.id && w.active).map((w) => w.id));
    // each person from their own last sample day; a real clock-in from the app (self) doesn't count, so one test shift
    // can't stop the rest of the week filling — and days before the last sample day keep their real gaps (days off)
    const lastSample = new Map<string, string>();
    for (const t of mine) if (!t.self && t.date > (lastSample.get(t.workerId) ?? "")) lastSample.set(t.workerId, t.date);
    for (let d = addDays(today, -14); d < today; d = addDays(d, 1)) {
      if ([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) continue; // weekends off (keeps sample weeks under the 48-hour limit)
      for (const j of db.jobs.filter((x) => x.rooferId === org.id && x.status === "in_progress" && (!x.startDate || x.startDate <= d))) {
        for (const w of j.crewIds) {
          if (!active.has(w) || taken.has(`${w}|${d}`)) continue; // one site a day
          if (d <= (lastSample.get(w) ?? "")) continue;
          const h = hash(`${w}|${d}`);
          const start = 7 * 60 + 25 + (h % 50); // 07:25–08:14
          const end = Math.min(start + 8 * 60 + ((h >>> 6) % 90), 19 * 60); // 8–9.5 hours, by 7pm
          const a = ukTimeToIso(d, hm(start)), b = ukTimeToIso(d, hm(end));
          if (!a || !b) continue;
          lastSample.set(w, d);
          db.timesheets.push({ id: `tdemo-${w}-${d}`, rooferId: org.id, workerId: w, jobId: j.id, date: d, clockIn: a, clockOut: b });
          taken.add(`${w}|${d}`);
          added++;
        }
      }
    }
  }
  return added;
}
