import "server-only";
// What a homeowner can follow live: each request's progress (sent → accepted → materials → work → finished), the roofing
// crew driving to their home (estimated from the arrival time the roofer gave, or "on site" once the crew clocks in),
// and the materials lorries/vans heading to their home. No trade prices or other customers' details.
import type { Db, Job, ServiceRequest } from "../types";
import { placeOf } from "./weathermap";
import { route } from "./routes";
import { trackedDeliveries, type TrackedDelivery } from "./tracking";
import { ukAt } from "../urgent";
import { ymd } from "../format";
import { shortDay } from "./quotes";

export type ProjectStep = { label: string; done: boolean; at?: string; now?: boolean };
export type CrewTrip = {
  id: string; roofer: string; color: string; phone: string; reason: string; // "Emergency repair" / "Survey" / "Work starts"
  from: [number, number]; fromTown: string; home: [number, number];
  route: [number, number][]; miles: number; minutes: number;
  arriveAt: number; arrivedAt?: number; // planned arrival; actual = first crew clock-in on the job that day
};
/** A roofer who has accepted the homeowner's request but isn't on the road yet: shown at their base on the map. */
export type BookedRoofer = { id: string; roofer: string; color: string; phone: string; from: [number, number]; fromTown: string; reason: string; when?: number };
export type HomeLive = { home: [number, number]; crews: CrewTrip[]; deliveries: TrackedDelivery[]; booked: BookedRoofer[] };
/** Is there anything to track yet? Only once a roofer has accepted (before that the map stays hidden). */
export const hasRoofer = (live: HomeLive | null | undefined): live is HomeLive => !!live && (live.crews.length + live.booked.length + live.deliveries.length > 0);

const HOUR = 3_600_000;

/** The request's progress bar. Emergencies: sent → accepted → crew on the way → on site → fixed. Quotes add survey and materials. */
export function projectSteps(db: Db, req: ServiceRequest, now: number, live?: HomeLive | null): ProjectStep[] {
  const offer = req.offers.find((o) => o.outcome === "chosen") ?? (req.kind === "emergency" ? req.offers.find((o) => o.status === "accepted") : undefined);
  const job = offer?.jobId ? db.jobs.find((j) => j.id === offer.jobId) : undefined;
  const firstIn = job ? db.timesheets.filter((t) => t.jobId === job.id).map((t) => t.clockIn).sort()[0] : undefined;
  const orders = job ? db.orders.filter((o) => o.jobId === job.id && o.status !== "cancelled") : [];
  const delivered = orders.filter((o) => o.status === "delivered" || o.status === "collected");
  const done = job?.status === "complete";
  const working = job?.status === "in_progress" || !!firstIn || done;
  if (req.kind === "emergency") {
    const visit = offer?.visitAt ? Date.parse(offer.visitAt) : undefined;
    const steps: ProjectStep[] = [
      { label: "Sent", done: true, at: req.createdAt },
      { label: "Roofer accepted", done: !!offer, at: offer?.respondedAt },
      // Same moment the map starts moving the crew: arrival time minus the drive (falls back to the arrival time itself)
      { label: "Crew on the way", done: working || (!!visit && now >= crewLeaves(live, job?.id, visit)) },
      { label: "Crew on site", done: working || !!job?.callout?.arrivedAt, at: job?.callout?.arrivedAt ?? firstIn },
      { label: "Made safe", done: !!job?.callout?.madeSafeAt && !job.callout.homeownerIssue || (done && !job?.callout), at: job?.callout?.madeSafeAt ?? job?.completedAt },
    ];
    return mark(steps);
  }
  const firstQuote = req.offers.map((o) => o.quote?.at).filter(Boolean).sort()[0];
  const steps: ProjectStep[] = [
    { label: "Sent", done: true, at: req.createdAt },
    { label: "Quotes in", done: !!firstQuote, at: firstQuote },
    { label: "Roofer chosen", done: !!req.chosenAt, at: req.chosenAt },
    { label: "Materials", done: orders.length > 0 && delivered.length === orders.length, at: delivered.map((o) => o.podAt ?? o.updatedAt).sort().at(-1) },
    { label: "Work under way", done: working, at: firstIn ?? (job?.startDate && working ? new Date(ukAt(job.startDate, "08:00")).toISOString() : undefined) },
    { label: "Finished", done, at: job?.completedAt },
  ];
  // Labour-only jobs (no materials ordered) skip the materials steps once work has started
  return mark(working && !orders.length ? steps.filter((x) => x.label !== "Materials") : steps);
}
/** "Now" goes on the step after the last one done, so it never points backwards. */
const crewLeaves = (live: HomeLive | null | undefined, jobId: string | undefined, visit: number) => {
  const c = live?.crews.find((x) => x.id === jobId);
  return c ? c.arriveAt - Math.max(5, c.minutes) * 60_000 : visit;
};
const mark = (s: ProjectStep[]) => { let last = -1; s.forEach((x, i) => { if (x.done) last = i; }); if (last >= 0 && last + 1 < s.length) s[last + 1].now = true; return s; };

/** Live map data for one homeowner (or one of their requests): crews coming today and materials on the way. */
export async function homeLive(db: Db, homeownerId: string, now: number, onlyRequest?: string): Promise<HomeLive | null> {
  const reqs = db.serviceRequests.filter((r) => r.homeownerId === homeownerId && (!onlyRequest || r.id === onlyRequest));
  const me = db.homeowners.find((h) => h.id === homeownerId);
  if (!me) return null;
  const homeP = placeOf(me.town, `home-${me.id}`);
  const home: [number, number] = [homeP.lng, homeP.lat];
  const today = ymd(now);
  const crews: CrewTrip[] = [];
  const booked: BookedRoofer[] = [];
  const jobs: Job[] = [];
  for (const r of reqs) {
    for (const o of r.offers.filter((x) => x.status === "accepted" && x.jobId && x.outcome !== "not_chosen")) { // a quote the homeowner turned down drops off
      const job = db.jobs.find((j) => j.id === o.jobId);
      if (!job || job.status === "cancelled") continue;
      jobs.push(job);
      const roofer = db.orgs.find((x) => x.id === job.rooferId);
      if (!roofer || job.status === "complete") continue;
      // Today's visit: the emergency call-out / survey time the roofer gave, or 08:00 on the first work day
      let arriveAt: number | undefined, reason = "";
      if (o.visitAt && ymd(Date.parse(o.visitAt)) === today) { arriveAt = Date.parse(o.visitAt); reason = r.kind === "emergency" ? "Emergency call-out" : "Survey visit"; }
      else if (job.startDate === today && job.status === "booked") { arriveAt = ukAt(today, "08:00"); reason = "Work starts today"; }
      const from0 = placeOf(roofer.town, roofer.id);
      const later = o.visitAt && Date.parse(o.visitAt) > now ? Date.parse(o.visitAt) : job.startDate && job.startDate > today ? ukAt(job.startDate, "08:00") : undefined;
      const atBase: BookedRoofer = { id: job.id, roofer: roofer.name.replace(" (demo)", ""), color: roofer.color, phone: roofer.phone ?? "", from: [from0.lng, from0.lat], fromTown: roofer.town,
        reason: r.kind === "emergency" ? "Emergency call-out" : o.visitAt && !job.startDate ? "Survey visit" : job.status === "in_progress" ? "Work in progress" : "Roof work", when: later };
      if (arriveAt == null) { booked.push(atBase); continue; }
      const clockIn = [...db.timesheets.filter((t) => t.jobId === job.id && t.date === today).map((t) => Date.parse(t.clockIn)), ...(job.callout?.arrivedAt ? [Date.parse(job.callout.arrivedAt)] : [])].sort()[0];
      if (!clockIn && now > arriveAt + 6 * HOUR) { booked.push(atBase); continue; } // stale trip: show them at base
      const from = placeOf(roofer.town, roofer.id);
      const rt = await route([from.lng, from.lat], home);
      crews.push({ id: job.id, roofer: roofer.name.replace(" (demo)", ""), color: roofer.color, phone: roofer.phone ?? "", reason, from: [from.lng, from.lat], fromTown: roofer.town, home, route: rt.coords, miles: rt.miles, minutes: rt.minutes, arriveAt, arrivedAt: clockIn });
    }
  }
  const jobIds = new Set(jobs.map((j) => j.id));
  const orderIds = new Set(db.orders.filter((o) => o.jobId && jobIds.has(o.jobId) && o.fulfilment === "delivery").map((o) => o.id));
  const deliveries = (orderIds.size ? await trackedDeliveries(db, { orderIds }, now) : [])
    .map((d) => ({ ...d, driver: undefined, receivedBy: undefined, site: home, route: d.route.length ? [...d.route.slice(0, -1), home] : d.route })); // end the line at the home pin (staff names stay private)
  return { home, crews, deliveries, booked };
}

export type HomeEvent = { key: string; at: number; until?: number; icon: string; title: string; text: string; href: string }; // until: stop popping up after this (news that would be out of date)
const clockUK = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const whenUK = (t: number) => new Date(t).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

/**
 * Everything that moved on a homeowner's jobs, for pop-up notifications: roofer accepted, materials ordered / on the
 * way / delivered, crew on the way (can be a future time — the browser shows it when the time comes), crew arrived,
 * job finished. Only this homeowner's own requests; no prices.
 */
export function homeEvents(db: Db, homeownerId: string, live: HomeLive | null): HomeEvent[] {
  const out: HomeEvent[] = [];
  const short = (id: string) => db.orgs.find((o) => o.id === id)?.short ?? "Your roofer";
  for (const r of db.serviceRequests.filter((x) => x.homeownerId === homeownerId)) {
    const href = `/find/r/${r.token}`;
    for (const o of r.offers.filter((x) => x.status === "accepted")) {
      const who = short(o.rooferId);
      if (r.kind === "quote") {
        if (o.visitAt && o.respondedAt) out.push({ key: `survey|${r.id}|${o.rooferId}`, at: Date.parse(o.respondedAt), icon: "📅", title: `${who} booked a survey`, text: `${whenUK(Date.parse(o.visitAt))} — they'll send their quote after the visit.`, href });
        if (o.quote) out.push({ key: `quote|${r.id}|${o.rooferId}|${o.quote.updatedAt ?? o.quote.at}`, at: Date.parse(o.quote.updatedAt ?? o.quote.at), icon: "📝", title: `${o.quote.updatedAt ? "Updated quote" : "New quote"} from ${who}`, text: `£${o.quote.price.toLocaleString("en-GB")} — start from ${shortDay(o.quote.startBy)}, ${o.quote.guaranteeYears}-year guarantee. Compare and choose.`, href });
        if (o.outcome === "chosen" && o.outcomeAt) out.push({ key: `chose|${r.id}`, at: Date.parse(o.outcomeAt), icon: "🤝", title: `You chose ${who}`, text: "They've been told and will confirm the start date.", href });
        if (o.outcome !== "chosen") continue; // only the chosen roofer's job, materials and crew follow
      }
      if (o.respondedAt && r.kind === "emergency") out.push({ key: `acc|${r.id}|${o.rooferId}`, at: Date.parse(o.respondedAt), icon: "✅", title: `${who} accepted your ${r.kind === "emergency" ? "emergency call" : "request"}`, text: o.visitAt ? (r.kind === "emergency" ? `A crew is expected about ${clockUK(Date.parse(o.visitAt))}.` : `Survey booked for ${whenUK(Date.parse(o.visitAt))}.`) : "They'll be in touch to arrange a time.", href });
      const job = o.jobId ? db.jobs.find((j) => j.id === o.jobId) : undefined;
      if (!job) continue;
      for (const ord of db.orders.filter((x) => x.jobId === job.id && x.status !== "cancelled")) {
        const sup = short(ord.supplierId);
        out.push({ key: `mat|${ord.id}`, at: Date.parse(ord.createdAt), icon: "📦", title: "Materials ordered", text: `${who} ordered materials for your roof from ${sup}.`, href: "/me" });
        const left = [...ord.events].reverse().find((e) => e.kind === "dispatched")?.at;
        if (left && ord.fulfilment === "delivery") out.push({ key: `van|${ord.id}`, at: Date.parse(left), icon: "🚚", title: "Materials on the way", text: `${sup}'s van has left with your materials — watch it on the live map.`, href: "/me" });
        if (ord.status === "delivered" || ord.status === "collected") out.push({ key: `del|${ord.id}`, at: Date.parse(ord.podAt ?? ord.updatedAt), icon: "📍", title: ord.status === "delivered" ? "Materials delivered" : "Materials collected", text: `Your materials from ${sup} ${ord.status === "delivered" ? "have arrived" : "were collected by your roofer"}.`, href: "/me" });
      }
      const co = job.callout;
      if (co?.arrivedAt) out.push({ key: `arrived|${job.id}`, at: Date.parse(co.arrivedAt), icon: "👷", title: `${who}'s crew has arrived`, text: `They got to you at ${clockUK(Date.parse(co.arrivedAt))} and are working on it now.`, href });
      if (co?.madeSafeAt && !co.homeownerIssue) out.push({ key: `safe|${job.id}|${co.madeSafeAt}`, at: Date.parse(co.madeSafeAt), icon: "✅", title: co.followUp ? "Your roof has been made safe" : "Your roof has been made safe — job done", text: `${co.note ?? ""}${co.followUp ? " A permanent repair is still needed — they'll send you a quote." : ""} Tap View to confirm it's sorted.`, href });
      if (job.status === "complete" && job.completedAt && !co) out.push({ key: `done|${job.id}`, at: Date.parse(job.completedAt), icon: "🎉", title: "Job finished", text: `${who} has finished the work${job.guarantee ? ` — your ${job.guarantee.years}-year guarantee is in My RoofLink` : ""}.`, href: "/me" });
    }
  }
  for (const c of live?.crews ?? []) {
    const day = new Date(c.arriveAt).toISOString().slice(0, 10);
    const leave = c.arriveAt - Math.max(5, c.minutes) * 60_000;
    out.push({ key: `crew|${c.id}|${day}`, at: leave, until: c.arrivedAt ?? c.arriveAt + 30 * 60_000, icon: "🛠️", title: `${c.roofer} crew is on the way`, text: `${c.reason} — arriving about ${clockUK(c.arriveAt)}. Follow them on the live map.`, href: "/me" });
    if (c.arrivedAt && !db.jobs.find((j) => j.id === c.id)?.callout?.arrivedAt) out.push({ key: `site|${c.id}|${day}`, at: c.arrivedAt, icon: "👷", title: "Crew has arrived", text: `${c.roofer} arrived at ${clockUK(c.arrivedAt)}.`, href: "/me" });
  }
  return out.sort((a, b) => a.at - b.at);
}

export type Phase = { from: number; icon: string; text: string; tone: "good" | "warn" | "bad" | "mute"; live: boolean };

/**
 * The live status line for a roofer the homeowner booked: each phase starts at a time (some in the future, e.g. the crew
 * setting off), and the page shows whichever is current — on the way, on site, made safe / finished.
 */
export function rooferPhases(db: Db, req: ServiceRequest, offer: ServiceRequest["offers"][number], live: HomeLive | null): Phase[] {
  const job = offer.jobId ? db.jobs.find((j) => j.id === offer.jobId) : undefined;
  if (!job || job.status === "cancelled") return [];
  const names = job.crewIds.map((id) => db.workers.find((w) => w.id === id)?.name.split(" ")[0]).filter(Boolean);
  const crew = names.length ? names.join(" & ") : "the crew";
  const trip = live?.crews.find((c) => c.id === job.id);
  const firstIn = db.timesheets.filter((t) => t.jobId === job.id).map((t) => Date.parse(t.clockIn)).sort()[0];
  const out: Phase[] = [];
  const at = (iso?: string) => (iso ? Date.parse(iso) : NaN);
  if (req.kind === "emergency") {
    const visit = at(offer.visitAt);
    out.push({ from: 0, icon: "✓", text: `Coming out — expected ${whenUK(visit)}`, tone: "good", live: false });
    const leave = trip ? trip.arriveAt - Math.max(5, trip.minutes) * 60_000 : visit - 30 * 60_000;
    if (!Number.isNaN(leave)) out.push({ from: leave, icon: "🚐", text: `On the way — ${crew} arriving about ${clockUK(trip?.arriveAt ?? visit)}`, tone: "warn", live: true });
    const co = job.callout;
    const arrived = at(co?.arrivedAt) || firstIn;
    if (arrived) out.push({ from: arrived, icon: "👷", text: `On site since ${clockUK(arrived)} — ${crew} ${names.length > 1 ? "are" : "is"} working on it`, tone: "warn", live: true });
    if (co?.madeSafeAt && !co.homeownerIssue) out.push({ from: at(co.madeSafeAt), icon: "✅", text: co.followUp ? `Made safe at ${clockUK(at(co.madeSafeAt))} — temporary fix, they'll quote for the permanent repair` : `Made safe at ${clockUK(at(co.madeSafeAt))} — job done`, tone: "good", live: false });
    if (co?.homeownerIssue) out.push({ from: at(co.homeownerIssue.at), icon: "⚠️", text: "Coming back to sort it — they've been alerted", tone: "bad", live: true });
    if (co?.homeownerOkAt) out.push({ from: at(co.homeownerOkAt), icon: "👍", text: `Sorted — you confirmed at ${clockUK(at(co.homeownerOkAt))}`, tone: "good", live: false });
  } else {
    if (offer.outcome !== "chosen") return [];
    out.push({ from: 0, icon: "✓", text: "You chose them — they'll confirm the start date", tone: "good", live: false });
    if (job.startDate && job.status !== "quoted") out.push({ from: at(req.chosenAt) || 1, icon: "📅", text: `Booked — starts ${shortDay(job.startDate)}`, tone: "good", live: false });
    if (trip) out.push({ from: trip.arriveAt - Math.max(5, trip.minutes) * 60_000, icon: "🚐", text: `On the way — ${crew} arriving about ${clockUK(trip.arriveAt)}`, tone: "warn", live: true });
    if (job.status === "in_progress" || job.status === "complete") out.push({ from: firstIn || at(job.startDate ? `${job.startDate}T07:00:00Z` : undefined) || 2, icon: "👷", text: `Work under way${firstIn ? ` — on site since ${clockUK(firstIn)}` : ""}`, tone: "warn", live: true });
    if (job.status === "complete") out.push({ from: at(job.completedAt) || 3, icon: "✅", text: `Finished ${job.completedAt ? whenUK(at(job.completedAt)) : ""}${job.guarantee ? ` — ${job.guarantee.years}-year guarantee` : ""}`, tone: "good", live: false });
  }
  return out.sort((a, b) => a.from - b.from);
}
