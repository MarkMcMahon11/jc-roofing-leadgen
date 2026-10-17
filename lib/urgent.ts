// Ongoing tasks with a deadline, per person: what they're in the middle of (so the app can keep their place) and when
// each one becomes late (so a hard alert fires instead of it being forgotten). Times are UK clock times.
import type { Db, Order, Org, Role, User } from "./types";
import { ACCEPT_ALERT_MIN } from "./engine";
import { awaitingAnswer, jobTypeLabel } from "./biz/marketplace";

export type Task = {
  key: string;
  href: string;
  label: string; // "HR-1575 · JC Roofing"
  next: string; // what to do next, e.g. "Finish picking"
  dueAt?: number; // when it becomes late (ms); a hard alert fires from then on
  late: string; // the alert text once it's late
  guard?: boolean; // half-done on this page: warn before closing the tab
};

const MIN = 60_000;
const LONDON = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hour12: false });

/** A UK wall-clock time on a UK date, as ms (BST/GMT safe). */
export function ukAt(day: string, hm: string): number {
  const guess = Date.parse(`${day}T${hm}:00Z`);
  const [h, m] = LONDON.format(guess).split(":").map(Number);
  const shift = ((h % 24) * 60 + m) - (Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5)));
  return guess - ((((shift + 720) % 1440) + 1440) % 1440 - 720) * MIN; // wrap to ±12 h (JS % keeps the sign)
}

/** Yard deadlines for an order on the day it's needed: start picking, ready, out on the van, delivered. */
export const DEADLINES: Record<Order["window"], { start: string; ready: string; out: string; done: string }> = {
  am: { start: "07:30", ready: "08:30", out: "09:00", done: "12:30" },
  pm: { start: "11:00", ready: "12:30", out: "13:00", done: "17:30" },
  any: { start: "10:00", ready: "12:00", out: "13:00", done: "17:30" },
};

const has = (r: Role, ...roles: Role[]) => roles.includes(r);
const hhmm = (t: number) => LONDON.format(t);

export function tasksFor(db: Db, user: User, org: Org): Task[] {
  const out: Task[] = [];
  const role = user.role;
  const name = (id: string) => db.orgs.find((o) => o.id === id)?.short ?? id;

  if (org.kind === "supplier") {
    for (const o of db.orders) {
      if (o.supplierId !== org.id) continue;
      const d = DEADLINES[o.window] ?? DEADLINES.any;
      const label = `${o.id} · ${name(o.rooferId)}`;
      const href = `/s/orders/${o.id}`;
      const at = (hm: string) => ukAt(o.neededBy, hm);
      const collect = o.fulfilment === "collect";
      if (o.issue?.open && o.status !== "cancelled" && has(role, "manager", "counter"))
        out.push({ key: `issue|${o.id}`, href, label, next: "Sort the problem the roofer reported", dueAt: Date.parse(o.issue.at) + 60 * MIN, late: `${label}: the roofer reported a problem over an hour ago — "${o.issue.text}"` });
      if (o.status === "submitted" && has(role, "manager", "counter"))
        out.push({ key: `accept|${o.id}`, href, label, next: "Accept it", dueAt: Date.parse(o.createdAt) + ACCEPT_ALERT_MIN * MIN, late: `${label} hasn't been accepted — the roofer is waiting for an answer` });
      else if (o.status === "accepted" && has(role, "manager", "counter", "yard"))
        out.push({ key: `pick|${o.id}`, href, label, next: "Start picking", dueAt: at(d.start), late: `${label} should be picking by ${d.start} to make the ${collect ? "collection" : "delivery"} on time` });
      else if (o.status === "picking" && has(role, "manager", "counter", "yard"))
        out.push({ key: `ready|${o.id}`, href, label, next: "Finish picking", dueAt: at(d.ready), late: `${label} is still being picked — it was due ready by ${d.ready}`, guard: true });
      else if (o.status === "ready" && !collect && has(role, "manager", "driver"))
        out.push({ key: `load|${o.id}`, href, label, next: "Load it and send it out", dueAt: at(d.out), late: `${label} is ready but not out on the van — it needed to leave by ${d.out}` });
      else if (o.status === "ready" && collect && has(role, "manager", "counter"))
        out.push({ key: `collect|${o.id}`, href, label, next: "Hand it over when they collect", dueAt: at("17:00"), late: `${label} is still waiting to be collected — call ${name(o.rooferId)}` });
      else if (o.status === "dispatched" && has(role, "manager", "driver"))
        out.push({ key: `pod|${o.id}`, href, label, next: "Mark delivered with a photo", dueAt: Math.max(at(d.done), Date.parse(o.updatedAt) + 4 * 60 * MIN), late: `${label} is still showing out on the van — mark it delivered with a photo, or ring the driver` });
    }
    return out;
  }

  if (org.kind !== "roofer") return out;
  const office = has(role, "owner", "office");
  if (office) {
    for (const r of db.serviceRequests) {
      const mine = r.offers.find((x) => x.rooferId === org.id);
      if (!mine) continue;
      // Quote requests: send your quote within a day of the survey (or of accepting); win → book the start within a day
      if (r.kind === "quote" && mine.status === "accepted" && !r.chosenAt && !mine.quote && r.status === "accepted")
        out.push({ key: `quote|${r.id}`, href: "/r/enquiries", label: `Quote · ${jobTypeLabel(r.jobType)} in ${r.town}`, next: "Send your quote", dueAt: Date.parse(mine.visitAt ?? mine.respondedAt ?? r.createdAt) + 24 * 60 * MIN, late: `The homeowner in ${r.town} is waiting for your ${jobTypeLabel(r.jobType).toLowerCase()} quote — other roofers may already have sent theirs` });
      if (mine.outcome === "chosen") {
        const j = db.jobs.find((x) => x.id === mine.jobId);
        if (j?.status === "quoted") out.push({ key: `won|${r.id}`, href: `/r/jobs/${j.id}`, label: `Won · ${j.ref} ${j.title}`, next: "Confirm the start date and book the crew", dueAt: Date.parse(r.chosenAt!) + 24 * 60 * MIN, late: `You won ${j.ref} (${r.town}) — the homeowner is waiting for you to confirm the start date` });
      }
      if (mine.status !== "sent") continue;
      const em = r.kind === "emergency";
      const sent = Date.parse(r.createdAt);
      // Lapsed requests drop out on the server's next render (isLive with real time is checked in liveTasks)
      out.push({
        key: `enq|${r.id}`, href: "/r/enquiries", label: `${em ? "Emergency" : "Enquiry"} · ${jobTypeLabel(r.jobType)} in ${r.town}`,
        next: em ? "Accept or decline" : "Send a quote or decline", dueAt: sent + (em ? 15 : 4 * 60) * MIN,
        late: em ? `Emergency from a homeowner in ${r.town} (${jobTypeLabel(r.jobType).toLowerCase()}) sent at ${hhmm(sent)} — answer now or another roofer gets it` : `Enquiry from a homeowner in ${r.town} (${jobTypeLabel(r.jobType).toLowerCase()}) has waited over 4 hours`,
      });
    }
  }
  // Emergency call-outs: everyone at the roofer (the crew taps it on site) — arrived, made safe; office handles a complaint
  const reqOf = new Map<string, Db["serviceRequests"][number]>();
  for (const r of db.serviceRequests) if (r.kind === "emergency") for (const o of r.offers) if (o.rooferId === org.id && o.jobId) reqOf.set(o.jobId, r);
  for (const j of db.jobs) {
    if (j.rooferId !== org.id || j.status === "cancelled" || (j.status === "complete" && !j.callout?.homeownerIssue)) continue;
    const r = reqOf.get(j.id);
    if (r?.kind !== "emergency") continue;
    const c = j.callout ?? {};
    const href = `/r/jobs/${j.id}`, label = `🚨 ${j.ref} · emergency in ${j.town}`;
    const visit = r.offers.find((o) => o.jobId === j.id)?.visitAt;
    const clockedIn = db.timesheets.some((t) => t.jobId === j.id);
    if (!c.arrivedAt && !clockedIn && visit && j.status !== "in_progress" && Date.now() - Date.parse(visit) < 24 * 60 * MIN)
      out.push({ key: `arrive|${j.id}`, href, label, next: "Tap “We've arrived”", dueAt: Date.parse(visit) + 30 * MIN, late: `${j.ref}: the crew was expected at ${hhmm(Date.parse(visit))} — tap “We've arrived”, or ring the homeowner if you're running late`, guard: false });
    else if (!c.madeSafeAt && j.status !== "complete")
      out.push({ key: `safe|${j.id}`, href, label, next: "Mark it made safe", dueAt: Date.parse(c.arrivedAt ?? db.timesheets.filter((t) => t.jobId === j.id).map((t) => t.clockIn).sort()[0] ?? visit ?? j.createdAt) + 4 * 60 * MIN, late: `${j.ref}: the crew has been on site over 4 hours — mark it made safe so the homeowner knows` });
    if (c.homeownerIssue && office)
      out.push({ key: `callissue|${j.id}`, href, label, next: "Call the homeowner and go back", dueAt: Date.parse(c.homeownerIssue.at) + 30 * MIN, late: `${j.ref}: the homeowner says it's still not right — “${c.homeownerIssue.text.slice(0, 80)}”` });
  }
  for (const o of db.orders) {
    if (o.rooferId !== org.id) continue;
    const href = `/r/orders/${o.id}`;
    const label = `${o.id} · ${o.jobRef}`;
    // Owner / office only: crew still see these in their to-do list, but a full-screen block is for the people who decide
    if (office && (o.status === "accepted" || o.status === "picking") && o.lines.some((l) => l.sub?.status === "proposed"))
      out.push({ key: `sub|${o.id}`, href, label, next: "Approve or decline the substitute", dueAt: Date.parse(o.updatedAt) + 30 * MIN, late: `${name(o.supplierId)} can't send ${o.id} (${o.jobRef}) until you answer the substitute they offered` });
    if (office && (o.status === "delivered" || o.status === "collected") && !o.receipt)
      out.push({ key: `chk|${o.id}`, href, label, next: "Check it in", dueAt: Date.parse(o.podAt ?? o.updatedAt) + 2 * 60 * MIN, late: `${o.id} (${o.jobRef}) arrived but hasn't been checked in — confirm it's all there or report a problem` });
    if (office && o.channel !== "app" && o.status === "submitted")
      out.push({ key: `phone|${o.id}`, href, label, next: "Check the phone order is right", dueAt: Date.parse(o.createdAt) + 60 * MIN, late: `${o.id} was logged from a phone call over an hour ago — check it's right before it's picked` });
  }
  return out;
}

/** Tasks as of now: drops enquiries that have lapsed. */
export function liveTasks(db: Db, user: User, org: Org, now: number) {
  const reqs = new Map(db.serviceRequests.map((r) => [r.id, r]));
  return tasksFor(db, user, org).filter((t) => {
    if (t.key.startsWith("quote|")) { const q = reqs.get(t.key.slice(6)); return !!q && !q.chosenAt && now - Date.parse(q.createdAt) < 30 * 86_400_000; } // homeowner never chose: drop it after a month
    if (!t.key.startsWith("enq|")) return true;
    const r = reqs.get(t.key.slice(4));
    return !!r && awaitingAnswer(r, now);
  });
}

export type PlaceTask = Pick<Task, "key" | "href" | "label" | "next" | "guard">;
const KEEP_MAX = 200, HARD_MAX = 25, SOON = 2 * 60 * MIN;

/**
 * What the page shell sends to the browser, kept small however busy the yard is:
 * - keep: open tasks for "keep your place" (the pages saved on this device first, then the most urgent, capped);
 * - hard: tasks already late or due within 2 hours (most overdue first, capped) for the hard alert.
 */
export function shellTasks(db: Db, user: User, org: Org, now: number, places: string[]) {
  const all = liveTasks(db, user, org, now).sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));
  const saved = new Set(places);
  const slim = (t: Task): PlaceTask => ({ key: t.key, href: t.href, label: t.label, next: t.next, ...(t.guard ? { guard: true } : {}) });
  const keep = [...all.filter((t) => saved.has(t.href)), ...all.filter((t) => !saved.has(t.href)).slice(0, KEEP_MAX)].map(slim);
  const hard = all.filter((t) => t.dueAt != null && t.dueAt <= now + SOON).slice(0, HARD_MAX);
  return { keep, hard };
}

/** For the page shell (keeps Date.now out of render). */
export const shellTasksNow = (db: Db, user: User, org: Org, places: string[]) => shellTasks(db, user, org, Date.now(), places);
