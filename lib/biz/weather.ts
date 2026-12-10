// Weather-aware scheduling. The forecast comes from Open-Meteo (free, no key). Everything except fetchForecast is
// pure, so the rules can be tested without the network. Moving a job is always a person's decision: nothing here
// changes the database.
import type { Db, Job, JobType, Notification } from "../types";
import { townCoords } from "../geo";
import { ymd } from "../format";

export type DayForecast = {
  date: string; // YYYY-MM-DD (UK)
  rainMm: number;
  rainProb: number; // %
  gustMph: number;
  windMph: number;
  code: number; // WMO weather code
};
export type Forecast = { town: string; days: DayForecast[]; fetchedAt: string };
export type Risk = "ok" | "caution" | "stop";
export type DayRisk = { level: Risk; reason: string };

// ---------------- rules (pure) ----------------

/** Work where the roof is opened up or wet mortar / adhesive is involved: rain ruins it. */
const OPEN_ROOF: JobType[] = ["reslate", "retile", "insurance", "chimney"];

// A high chance of rain only stops work when some real rain is expected (probMinMm): a 90% chance of a spit of
// drizzle is a "have the sheets ready" day in Galloway, not a lost day.
const RAIN_RULES: Record<"flat" | "open" | "light", { stopMm: number; stopProb: number; probMinMm: number; cautionMm: number; cautionProb: number; why: string }> = {
  // GRP resin won't cure on a damp deck: it needs a properly dry day.
  flat: { stopMm: 1, stopProb: 40, probMinMm: 0, cautionMm: 0.3, cautionProb: 25, why: "GRP needs a dry deck" },
  open: { stopMm: 5, stopProb: 70, probMinMm: 1, cautionMm: 2, cautionProb: 50, why: "roof will be open" },
  light: { stopMm: 10, stopProb: 90, probMinMm: 3, cautionMm: 5, cautionProb: 70, why: "wet and slippery on the roof" },
};

export const GUST_STOP = 40; // mph: stop working at height
export const GUST_CAUTION = 30;
export const STORM_GUST = 50; // mph: worth a storm alert to past customers

const rainRule = (type?: JobType) => (type === "flat" ? RAIN_RULES.flat : !type || OPEN_ROOF.includes(type) ? RAIN_RULES.open : RAIN_RULES.light);

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

/** How safe/sensible a day is for roofing. With no job type the slating/tiling (open roof) rules apply. */
export function riskFor(day: DayForecast, type?: JobType): DayRisk {
  const stop: string[] = [];
  const caution: string[] = [];
  const c = day.code;
  if (c >= 95) stop.push("thunder and lightning");
  else if ((c >= 71 && c <= 77) || c === 85 || c === 86) stop.push("snow — icy roof");
  else if (c === 56 || c === 57 || c === 66 || c === 67) stop.push("freezing rain — icy roof");

  if (day.gustMph >= GUST_STOP) stop.push(`gusts ${Math.round(day.gustMph)} mph — too windy to work at height`);
  else if (day.gustMph >= GUST_CAUTION) caution.push(`gusts ${Math.round(day.gustMph)} mph — secure sheets and loose materials`);

  const r = rainRule(type);
  const rainTxt = `${fmt(day.rainMm)} mm rain (${Math.round(day.rainProb)}% chance)`;
  if (day.rainMm >= r.stopMm || (day.rainProb >= r.stopProb && day.rainMm >= r.probMinMm)) stop.push(`${rainTxt} — ${r.why}`);
  else if (day.rainMm >= r.cautionMm || day.rainProb >= r.cautionProb) caution.push(`${rainTxt} — have sheeting ready`);

  if (stop.length) return { level: "stop", reason: cap(stop.join("; ")) };
  if (caution.length) return { level: "caution", reason: cap(caution.join("; ")) };
  return { level: "ok", reason: "Workable" };
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Plain words for a WMO weather code. */
export function describeCode(code: number): { label: string; kind: "sun" | "part" | "cloud" | "fog" | "drizzle" | "rain" | "snow" | "storm" } {
  if (code === 0) return { label: "Sunny", kind: "sun" };
  if (code <= 2) return { label: "Bright spells", kind: "part" };
  if (code === 3) return { label: "Cloudy", kind: "cloud" };
  if (code === 45 || code === 48) return { label: "Fog", kind: "fog" };
  if (code >= 51 && code <= 57) return { label: "Drizzle", kind: "drizzle" };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: code >= 80 ? "Showers" : "Rain", kind: "rain" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: "Snow", kind: "snow" };
  if (code >= 95) return { label: "Thunderstorms", kind: "storm" };
  return { label: "Mixed", kind: "cloud" };
}

// ---------------- dates (pure, YYYY-MM-DD strings) ----------------

const D = 86_400_000;
const at = (d: string) => Date.parse(`${d}T12:00:00Z`);
export const addDays = (d: string, n: number) => new Date(at(d) + n * D).toISOString().slice(0, 10);
export const isSunday = (d: string) => new Date(at(d)).getUTCDay() === 0;
export const isYmd = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(at(d)) && addDays(d, 0) === d;

/** The working days of a job: `days` days from `start`, skipping Sundays (a Sunday start rolls to Monday). */
export function workDays(start: string, days: number): string[] {
  const out: string[] = [];
  let d = start;
  for (let guard = 0; out.length < Math.max(1, days) && guard < 400; guard++, d = addDays(d, 1)) if (!isSunday(d)) out.push(d);
  return out;
}

export const jobDays = (job: Pick<Job, "startDate" | "days">) => (job.startDate ? workDays(job.startDate, job.days || 1) : []);

/**
 * Earliest start on or after `fromDate` where every one of the job's working days (Sundays skipped) is in the
 * forecast and not a "stop" day. Null if the forecast doesn't show a long enough dry spell.
 */
export function nextDryStart(forecast: Forecast | null, fromDate: string, days: number, type?: JobType): string | null {
  if (!forecast?.days.length) return null;
  const byDate = new Map(forecast.days.map((d) => [d.date, d]));
  const last = forecast.days[forecast.days.length - 1].date;
  for (let start = fromDate; start <= last; start = addDays(start, 1)) {
    if (isSunday(start)) continue;
    const need = workDays(start, days);
    if (need[need.length - 1] > last) return null;
    if (need.every((d) => { const f = byDate.get(d); return !!f && riskFor(f, type).level !== "stop"; })) return start;
  }
  return null;
}

export type JobDayRisk = { date: string; day: DayForecast | null; risk: DayRisk | null };
/** Each of a job's working days with its forecast and risk (null when outside the forecast). */
export function jobRisk(job: Job, forecast: Forecast | null): JobDayRisk[] {
  const byDate = new Map((forecast?.days ?? []).map((d) => [d.date, d]));
  return jobDays(job).map((date) => {
    const day = byDate.get(date) ?? null;
    return { date, day, risk: day ? riskFor(day, job.type) : null };
  });
}

/** Booked / on-site jobs of a roofer that have working days from `from` to `to` (inclusive). */
export function scheduledJobs(db: Db, rooferId: string, from: string, to: string): Job[] {
  return db.jobs.filter((j) => j.rooferId === rooferId && (j.status === "booked" || j.status === "in_progress") && j.startDate && j.startDate <= to && (j.status === "in_progress" || jobDays(j).some((d) => d >= from)));
}

export const worstOf = (rs: (DayRisk | null)[]): Risk => (rs.some((r) => r?.level === "stop") ? "stop" : rs.some((r) => r?.level === "caution") ? "caution" : "ok");

// ---------------- forecast (network) ----------------

const TTL = 30 * 60_000;
const FAIL_TTL = 2 * 60_000;
const cache = new Map<string, { at: number; value: Forecast | null }>();

/** The town we forecast for: the job's town if we know it, else the fallback (company's town), else Dumfries. */
export function forecastTown(town: string, fallback?: string): string {
  if (townCoords(town)) return town.trim();
  if (fallback && townCoords(fallback)) return fallback.trim();
  return "Dumfries";
}

type OpenMeteo = { daily?: { time?: string[]; precipitation_sum?: (number | null)[]; precipitation_probability_max?: (number | null)[]; wind_gusts_10m_max?: (number | null)[]; wind_speed_10m_max?: (number | null)[]; weather_code?: (number | null)[] } };

export function parseOpenMeteo(town: string, json: OpenMeteo, fetchedAt: string): Forecast | null {
  const d = json?.daily;
  if (!d?.time?.length) return null;
  const n = (a: (number | null)[] | undefined, i: number) => (typeof a?.[i] === "number" && Number.isFinite(a[i]) ? (a[i] as number) : 0);
  return {
    town, fetchedAt,
    days: d.time.map((date, i) => ({ date, rainMm: n(d.precipitation_sum, i), rainProb: n(d.precipitation_probability_max, i), gustMph: n(d.wind_gusts_10m_max, i), windMph: n(d.wind_speed_10m_max, i), code: n(d.weather_code, i) })),
  };
}

/** 16-day daily forecast for a D&G town. Never throws: null means "Forecast unavailable". Cached per town. */
export async function fetchForecast(town: string): Promise<Forecast | null> {
  const name = forecastTown(town);
  const hit = cache.get(name);
  if (hit && Date.now() - hit.at < (hit.value ? TTL : FAIL_TTL)) return hit.value;
  const [lat, lng] = townCoords(name) ?? [55.0709, -3.6051];
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=precipitation_sum,precipitation_probability_max,wind_gusts_10m_max,wind_speed_10m_max,weather_code&wind_speed_unit=mph&timezone=Europe%2FLondon&forecast_days=16`;
  let value: Forecast | null = null;
  try {
    const res = await fetch(url, { next: { revalidate: 1800 }, signal: AbortSignal.timeout(3500) });
    if (res.ok) value = parseOpenMeteo(name, (await res.json()) as OpenMeteo, new Date().toISOString());
  } catch (e) {
    console.warn("[weather] forecast failed for", name, e instanceof Error ? e.message : e);
  }
  cache.set(name, { at: Date.now(), value });
  return value;
}

/** Forecasts for several towns at once, keyed by the town name as given. */
export async function fetchForecasts(towns: string[], fallback?: string): Promise<Map<string, Forecast | null>> {
  const uniq = [...new Set(towns)];
  const got = await Promise.all(uniq.map((t) => fetchForecast(forecastTown(t, fallback))));
  return new Map(uniq.map((t, i) => [t, got[i]]));
}

// ---------------- dashboard ----------------

/** Jobs at risk from the weather in the next 3 days, for the dashboard. Moving them stays a human decision. */
export async function weatherAlerts(db: Db, rooferId: string, now: number, forecasts?: Map<string, Forecast | null>): Promise<{ text: string; href: string; level: Notification["level"] }[]> {
  const org = db.orgs.find((o) => o.id === rooferId);
  const today = ymd(now);
  const end = addDays(today, 2);
  const jobs = scheduledJobs(db, rooferId, today, end);
  if (!jobs.length) return [];
  const fc = forecasts ?? (await fetchForecasts(jobs.map((j) => j.town), org?.town));
  const out: { text: string; href: string; level: Notification["level"] }[] = [];
  for (const j of jobs) {
    const f = fc.get(j.town) ?? null;
    if (!f) continue;
    const soon = jobRisk(j, f).filter((d) => d.date >= today && d.date <= end && d.risk && d.risk.level !== "ok");
    const stop = soon.find((d) => d.risk!.level === "stop");
    const first = stop ?? soon[0];
    if (!first) continue;
    out.push({
      text: `${j.ref} ${j.title}, ${j.town}: ${stop ? "weather stop" : "watch the weather"} ${first.date === today ? "today" : first.date === addDays(today, 1) ? "tomorrow" : "on " + first.date} — ${first.risk!.reason}`,
      href: `/r/jobs/${j.id}`,
      level: stop ? "warning" : "info",
    });
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === "warning" ? -1 : 1));
}

/** Where to move a booked job with a weather stop: the first dry-enough spell after its current start (and after today). */
export function suggestMove(job: Job, forecast: Forecast | null, today: string): string | null {
  if (job.status !== "booked" || !job.startDate) return null;
  const from = [addDays(today, 1), addDays(job.startDate, 1)].sort()[1];
  return nextDryStart(forecast, from, job.days || 1, job.type);
}
