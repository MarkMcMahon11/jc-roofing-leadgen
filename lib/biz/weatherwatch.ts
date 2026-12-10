// Weather Watch: for every booked / on-site job working in the next 48 hours, look at the hourly forecast for that
// spot and warn the owner and the job's crew about ice, hail, heavy rain or high wind — with a clear recommendation.
// Pure (mutates db): the forecast is passed in, so it's testable and the caller decides when to fetch it.
import type { Db, Job } from "../types";
import type { GridForecast, HourCell } from "./weathermap";
import { queueMessage } from "./common";
import { ymd } from "../format";

export type Hazard = "ice" | "hail" | "heavy rain" | "wind";
export type Advice = { level: "stop" | "caution"; hazards: Hazard[]; headline: string; advice: string; from: number; to: number };

const HAIL = new Set([96, 99]);
const FREEZING = new Set([56, 57, 66, 67]); // freezing drizzle / rain
const hourUK = (t: number) => Number(new Date(t).toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: "Europe/London" }));
const timeUK = (t: number) => new Date(t).toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const dayUK = (t: number) => new Date(t).toLocaleDateString("en-GB", { weekday: "long", timeZone: "Europe/London" });

/** Working days of a job (skipping Sundays) as YYYY-MM-DD. */
export function workDays(job: Job): string[] {
  if (!job.startDate) return [];
  const out: string[] = [];
  let t = Date.parse(`${job.startDate}T12:00:00Z`);
  while (out.length < Math.max(1, job.days)) {
    if (new Date(t).getUTCDay() !== 0) out.push(new Date(t).toISOString().slice(0, 10));
    t += 86_400_000;
  }
  return out;
}

/** Assess one working day (07:00–17:00 UK) at one place. Returns null when it's fine. */
export function assessDay(hours: HourCell[], day: string, jobType: Job["type"]): Advice | null {
  const work = hours.filter((h) => ymd(h.t) === day && hourUK(h.t) >= 7 && hourUK(h.t) < 17);
  if (!work.length) return null;
  const hazards = new Set<Hazard>();
  const hail = work.filter((h) => HAIL.has(h.code));
  const ice = work.filter((h) => h.temp <= 1 || FREEZING.has(h.code));
  const heavy = work.filter((h) => h.rain >= 2);
  const wind = work.filter((h) => h.gust >= 40);
  const wet = work.filter((h) => h.rain >= 0.3);
  if (hail.length) hazards.add("hail");
  if (ice.length) hazards.add("ice");
  if (heavy.length) hazards.add("heavy rain");
  if (wind.length) hazards.add("wind");
  const flat = jobType === "flat";
  const all = [...hail, ...ice, ...heavy, ...wind].sort((a, b) => a.t - b.t);
  if (!all.length && !(flat && wet.length)) return null;
  const from = (all[0] ?? wet[0]).t, to = (all.at(-1) ?? wet.at(-1)!).t + 3_600_000;
  const maxGust = Math.max(...work.map((h) => h.gust));
  const totalRain = Math.round(work.reduce((s, h) => s + h.rain, 0) * 10) / 10;
  const minTemp = Math.min(...work.map((h) => h.temp));

  // Recommendation
  const iceOnlyEarly = ice.length > 0 && !hail.length && !heavy.length && !wind.length && ice.every((h) => hourUK(h.t) < 11);
  let level: Advice["level"] = "stop";
  let advice: string;
  if (hail.length) advice = `Do not proceed: hail / thunderstorms forecast ${timeUK(hail[0].t)}–${timeUK(hail.at(-1)!.t + 3_600_000)}. Keep the crew off the roof, make the roof watertight the day before, and tie down sheets and loose materials.`;
  else if (wind.length) advice = `Do not proceed with work at height: gusts up to ${maxGust} mph from ${timeUK(wind[0].t)}. Secure scaffold sheeting, stacked slates/tiles and skips. Ground work only.`;
  else if (heavy.length && !flat) advice = `Do not strip the roof: heavy rain (${totalRain} mm in working hours, heaviest ${timeUK(heavy[0].t)}). Keep the roof covered; only small repairs under cover. Consider moving the start on the Schedule.`;
  else if (flat && (heavy.length || wet.length)) advice = `Do not lay GRP / torch-on: rain forecast ${timeUK((heavy[0] ?? wet[0]).t)} — resin and membranes need a dry deck. Move the flat-roof day.`;
  else if (iceOnlyEarly) {
    level = "caution";
    const clear = ice.at(-1)!.t + 3_600_000;
    advice = `Proceed with caution: frost / ice on roofs until about ${timeUK(clear)} (low of ${minTemp}°C). Start after ${timeUK(clear)} once surfaces are dry, check ladders and scaffold boards for ice, grit access routes.`;
  } else if (ice.length) advice = `Do not proceed with work at height: ice risk most of the day (low of ${minTemp}°C). Slates, tiles and boards will be slippery.`;
  else { level = "caution"; advice = "Proceed with caution."; }

  const names = [...hazards].join(", ");
  const headline = `${level === "stop" ? "⛔" : "⚠️"} ${names.charAt(0).toUpperCase() + names.slice(1)} ${dayUK(from)} ${timeUK(from)}–${timeUK(to)}`;
  return { level, hazards: [...hazards], headline, advice, from, to };
}

function nearestCell(grid: GridForecast[], lat: number, lng: number) {
  let best = grid[0], bd = Infinity;
  for (const g of grid) {
    const d = (g.point.lat - lat) ** 2 + ((g.point.lng - lng) * 0.57) ** 2;
    if (d < bd) { bd = d; best = g; }
  }
  return best;
}

/**
 * Warn owner + crew of every job at risk in the next 48 h. Idempotent per job, day and hazard set (no repeat messages).
 * `place(job)` gives the job's coordinates. Returns how many jobs were warned.
 */
export function weatherWatch(db: Db, now: number, grid: GridForecast[], place: (job: Job) => { lat: number; lng: number }, onlyRooferId?: string): number {
  if (!grid.length) return 0;
  const horizon = [ymd(now), ymd(now + 86_400_000), ymd(now + 2 * 86_400_000)];
  let warned = 0;
  for (const job of db.jobs.filter((j) => (j.status === "booked" || j.status === "in_progress") && (!onlyRooferId || j.rooferId === onlyRooferId))) {
    const days = workDays(job).filter((d) => horizon.includes(d));
    if (!days.length) continue;
    const { lat, lng } = place(job);
    const cell = nearestCell(grid, lat, lng);
    for (const day of days) {
      const a = assessDay(cell.hours.filter((h) => h.t >= now - 3_600_000), day, job.type);
      if (!a) continue;
      const reason = `weather watch ${day} ${a.hazards.sort().join("+")}`;
      if (db.messages.some((m) => m.ref === job.id && m.reason === reason)) continue;
      const body = `${a.headline} at ${job.ref} ${job.title}, ${job.address}.\n${a.advice}`;
      const owner = db.users.find((u) => u.orgId === job.rooferId && u.role === "owner");
      queueMessage(db, { orgId: job.rooferId, channel: "whatsapp", to: "owner", toName: owner?.name ?? "Owner", body, reason, ref: job.id });
      for (const wid of job.crewIds) {
        const w = db.workers.find((x) => x.id === wid);
        if (w) queueMessage(db, { orgId: job.rooferId, channel: "whatsapp", to: w.phone, toName: w.name, body, reason, ref: job.id });
      }
      db.notifications.unshift({ id: `ww_${job.id}_${day}_${a.hazards.join("")}`, at: new Date(now).toISOString(), orgId: job.rooferId, text: `Weather Watch — ${job.ref}: ${a.headline}. ${a.advice}`, href: `/r/jobs/${job.id}`, level: a.level === "stop" ? "warning" : "action", readBy: [] });
      warned++;
    }
  }
  return warned;
}
