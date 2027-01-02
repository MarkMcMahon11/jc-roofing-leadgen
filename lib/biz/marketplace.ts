// "Find a verified roofer": homeowners ask for a roofer; the request goes to the nearest verified roofers with a free crew.
// Verified = proven by real work on the D&G Roof Network (finished jobs, guarantees, safety records), not by paying to be listed.
import type { Db, Job, JobType, Org, ServiceRequest } from "../types";
import { insured } from "./protections";
import { bookings } from "./assign";
import { milesBetween } from "../geo";

export const JOB_TYPES: { type: JobType; label: string; hint: string }[] = [
  { type: "repair", label: "Roof repair", hint: "Slipped or broken slates/tiles, small leaks" },
  { type: "insurance", label: "Storm damage", hint: "Wind or storm damage, insurance claims" },
  { type: "reslate", label: "Re-slate", hint: "Replace a slate roof" },
  { type: "retile", label: "Re-tile", hint: "Replace a tiled roof" },
  { type: "flat", label: "Flat roof", hint: "GRP / felt flat roofs, garages, extensions" },
  { type: "gutters", label: "Gutters & fascias", hint: "Leaking gutters, downpipes, fascias, soffits" },
  { type: "chimney", label: "Chimney", hint: "Repointing, flashing, rebuilds" },
  { type: "leadwork", label: "Leadwork", hint: "Flashings, valleys, bays" },
  { type: "solar", label: "Solar panels", hint: "Supply and fit solar panels on the roof" },
];
export const jobTypeLabel = (t: JobType) => JOB_TYPES.find((x) => x.type === t)?.label ?? t;

/** Photos a homeowner can attach to one request. */
export const MAX_REQUEST_PHOTOS = 6;

const MIN_DONE = 3; // a roofer needs this many finished jobs on the network to be listed
const DAY = 86_400_000;
const LONDON = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
const ymd = (t: number) => LONDON.format(t);
const hourUK = (t: number) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "numeric", hour12: false }).format(t));

export type RooferMatch = {
  rooferId: string; name: string; short: string; color: string; town: string; logo?: Org["logo"];
  miles: number | null; driveMins: number | null;
  jobsDone: number; guarantees: number; years: number; safetyKept: boolean;
  freeFrom: string; // first day with a free crew (YYYY-MM-DD)
  freeLabel: string;
  score: number;
};

/** First day (from today, skipping Sundays) when at least two of the roofer's active crew aren't booked on another job. */
export function earliestFreeDay(db: Db, rooferId: string, now: number, emergency: boolean): string {
  const crew = db.workers.filter((w) => w.rooferId === rooferId && w.active);
  const booked = bookings(db, rooferId);
  const need = 2;
  const base = Date.parse(`${ymd(now)}T12:00:00Z`); // walk UK calendar dates, not raw times (BST / clock-change safe)
  for (let i = 0; i < 21; i++) {
    const day = new Date(base + i * DAY);
    if (i === 0 && !emergency && hourUK(now) >= 14) continue; // too late in the day to book a survey today
    if (day.getUTCDay() === 0 && !emergency) continue; // Sunday
    const d = day.toISOString().slice(0, 10);
    const free = crew.filter((w) => !booked.get(w.id)?.has(d)).length;
    if (free >= need) return d;
  }
  return new Date(base + 21 * DAY).toISOString().slice(0, 10);
}

const dayLabel = (d: string, now: number) => {
  if (d === ymd(now)) return "Today";
  if (d === ymd(now + DAY)) return "Tomorrow";
  const t = new Date(`${d}T12:00:00Z`);
  return t.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
};

/** Verified roofers for a town (3+ finished jobs, a crew of two, checked insurance), best first: emergencies by soonest crew then distance; quotes by distance, soonest and track record. */
export function matchRoofers(db: Db, town: string, kind: ServiceRequest["kind"], now: number, limit = 5): RooferMatch[] {
  const out: RooferMatch[] = [];
  const doneBy = new Map<string, Db["jobs"]>(); // group finished jobs by roofer in one pass
  for (const j of db.jobs) if (j.status === "complete") doneBy.set(j.rooferId, [...(doneBy.get(j.rooferId) ?? []), j]);
  for (const r of db.orgs.filter((o) => o.kind === "roofer")) {
    const done = doneBy.get(r.id) ?? [];
    if (done.length < MIN_DONE) continue;
    if (!insured(r, now)) continue; // public liability checked by the system owner and still in date
    if (db.workers.filter((w) => w.rooferId === r.id && w.active).length < 2) continue; // needs a crew of at least two
    const miles = milesBetween(town, r.town);
    if (miles == null || miles > 45) continue; // unknown town or too far to serve
    const first = done.map((j) => j.createdAt).sort()[0];
    const years = first ? Math.floor((now - Date.parse(first)) / (365 * DAY)) : 0;
    const freeFrom = earliestFreeDay(db, r.id, now, kind === "emergency");
    const waitDays = Math.round((Date.parse(`${freeFrom}T12:00:00Z`) - Date.parse(`${ymd(now)}T12:00:00Z`)) / DAY);
    const m = miles;
    const score = kind === "emergency" ? waitDays * 100 + m : m * 2 + waitDays * 6 - Math.min(done.length, 40) * 0.5;
    out.push({
      rooferId: r.id, name: r.name, short: r.short, color: r.color, logo: r.logo, town: r.town, miles, driveMins: miles == null ? null : Math.max(5, Math.round(miles * 1.9)),
      jobsDone: done.length, guarantees: done.filter((j) => j.guarantee).length, years, safetyKept: done.filter((j) => j.rams?.signed.length).length >= Math.ceil(done.length / 2), // most finished jobs have signed RAMS
      freeFrom, freeLabel: dayLabel(freeFrom, now), score,
    });
  }
  return out.sort((a, b) => a.score - b.score).slice(0, limit);
}

/** Open enquiries waiting on a roofer (newest first). */
export function enquiriesFor(db: Db, roofer: Org) {
  return db.serviceRequests
    .filter((r) => r.offers.some((o) => o.rooferId === roofer.id))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const offerOf = (r: ServiceRequest, rooferId: string) => r.offers.find((o) => o.rooferId === rooferId);


/** Unanswered requests lapse: an emergency after 2 hours, a quote request after 7 days. */
export function isLive(r: ServiceRequest, now: number) {
  if (r.status !== "open") return false;
  return now - Date.parse(r.createdAt) < (r.kind === "emergency" ? 2 * 3_600_000 : 7 * DAY);
}
/** Status as the homeowner and roofers should see it (open requests past their window show as expired). */
export const statusOf = (r: ServiceRequest, now: number): ServiceRequest["status"] => (r.status === "open" && !isLive(r, now) ? "expired" : r.status);

/**
 * Can a roofer who hasn't answered yet still answer? Quote requests stay open to every chosen roofer (others accepting
 * doesn't close them) until the homeowner chooses a quote, cancels, or the week runs out; an emergency closes as soon as
 * one roofer takes it.
 */
export function awaitingAnswer(r: ServiceRequest, now: number) {
  if (r.chosenAt || (r.status !== "open" && r.status !== "accepted")) return false;
  if (r.kind === "emergency" && r.status !== "open") return false;
  return now - Date.parse(r.createdAt) < (r.kind === "emergency" ? 2 * 3_600_000 : 7 * DAY);
}

/** The homeowner request a job came from (older jobs only have the link on the request's offer). */
export const requestOfJob = (db: Db, job: Pick<Job, "id" | "requestId">) =>
  (job.requestId ? db.serviceRequests.find((r) => r.id === job.requestId) : undefined) ?? db.serviceRequests.find((r) => r.offers.some((o) => o.jobId === job.id));
