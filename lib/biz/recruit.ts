// Recruitment: people looking for roofing work apply once (/careers), and every roofing company on the network sees
// them on the network feed (/r/feed), shortlists them and messages them. Pure functions over the Db (no I/O), so pages,
// server actions, the daily run and tests share them. Who may message whom lives in inbox.ts.
import { z } from "zod";
import type { Applicant, Db, Org } from "../types";
import { milesBetween, TOWN_NAMES } from "../geo";
import { queueMessage } from "./common";

const DAY = 86_400_000;
export const OPEN_DAYS = 90; // on the feed this long, then hidden until the applicant renews
export const KEEP_DAYS = 180; // a hidden or filled application is deleted this long after its last change
export const RECRUIT_CONSENT_VERSION = "2026-12-19"; // CVs added

export { ROLES, EXPERIENCE, AGES, HOURS, START, TRAVEL, SKILLS, TICKETS, STAGES, shortName, firstName, initials } from "./recruit-labels";
export type { Stage } from "./recruit-labels";
import { ROLES, EXPERIENCE, AGES, HOURS, START, TRAVEL, SKILLS, TICKETS, shortName } from "./recruit-labels";
import type { Stage } from "./recruit-labels";

const keys = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const phone = z.string().trim().transform((s) => s.replace(/[^\d+]/g, "")).refine((s) => /^(\+44|0)7\d{9}$/.test(s), "Enter a UK mobile number, like 07700 900123.");

/** What an applicant fills in (also used to edit it later). Everything is checked here, never trusted from the browser. */
export const ApplicationForm = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(60).refine((s) => /\s/.test(s), "Enter your first and last name."),
  phone,
  email: z.string().trim().max(120).refine((s) => s === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s), "Check your email address, or leave it empty."),
  town: z.string().trim().min(2, "Pick your town.").max(60),
  ageBand: z.enum(keys(AGES), { message: "Pick your age group." }),
  role: z.enum(keys(ROLES), { message: "Pick what you're looking for." }),
  experience: z.enum(keys(EXPERIENCE), { message: "Pick your experience." }),
  skills: z.array(z.enum(keys(SKILLS))).max(10).default([]),
  tickets: z.array(z.enum(keys(TICKETS))).max(6).default([]),
  hours: z.enum(keys(HOURS)).default("full"),
  start: z.enum(keys(START)).default("now"),
  travel: z.coerce.number().refine((n) => (TRAVEL as readonly number[]).includes(n), "Pick how far you'll travel."),
  about: z.string().trim().min(20, "Write a few lines about yourself (at least 20 characters).").max(600, "Keep it under 600 characters."),
  showPhone: z.boolean().default(false),
});
export type ApplicationInput = z.infer<typeof ApplicationForm>;

// ---------------- Showing an applicant ----------------

export const knownTown = (t: string) => TOWN_NAMES.find((n) => n.toLowerCase() === t.trim().toLowerCase()) ?? t.trim();

/** On the feed: open and not past its 90 days. */
export const isLive = (a: Applicant, now: number) => a.status === "open" && Date.parse(a.expiresAt) > now;
export const daysLeft = (a: Applicant, now: number) => Math.max(0, Math.ceil((Date.parse(a.expiresAt) - now) / DAY));

/** A company may open someone's application (and CV) while it's on the feed, or later if it's already involved with them. */
export function companyCanSee(db: Db, a: Applicant, orgId: string, now: number) {
  if (isLive(a, now) || a.picks[orgId] || a.hiredBy === orgId) return true;
  return db.conversations.some((c) => [c.a, c.b].some((p) => p.kind === "applicant" && p.id === a.id) && [c.a, c.b].some((p) => p.kind === "org" && p.id === orgId));
}

/** Companies that have shown interest (shortlisted, messaged or interviewing), for the applicant's "3 companies interested". */
export function interestedIn(db: Db, a: Applicant): string[] {
  const viaPicks = Object.entries(a.picks).filter(([, p]) => p.stage !== "not_now").map(([id]) => id);
  const viaChat = db.conversations.filter((c) => (c.a.kind === "applicant" && c.a.id === a.id) || (c.b.kind === "applicant" && c.b.id === a.id))
    .map((c) => (c.a.kind === "org" ? c.a.id : c.b.id));
  return [...new Set([...viaPicks, ...viaChat])].filter((id) => db.orgs.some((o) => o.id === id));
}

/** Straight-line miles from the company's town, or null when either town isn't known. */
export const milesFrom = (org: Pick<Org, "town">, a: Pick<Applicant, "town">) => milesBetween(knownTown(org.town), knownTown(a.town));
/** Roofing companies within the distance the applicant will travel (plus a little slack); all of them if we can't tell. */
export function nearbyRoofers(db: Db, a: Applicant): Org[] {
  return db.orgs.filter((o) => o.kind === "roofer").filter((o) => { const m = milesFrom(o, a); return m === null || m <= a.travel + 5; });
}

// ---------------- The network feed ----------------

export type FeedItem =
  | { kind: "applicant"; at: string; a: Applicant; miles: number | null; interested: number; mine?: Applicant["picks"][string]; isNew: boolean }
  | { kind: "hired"; at: string; a: Applicant; by: Org };
export type FeedFilter = { role?: Applicant["role"]; near?: boolean; shortlist?: boolean };

/** What a roofing company sees on its feed: people looking for work (newest first) and recent hires on the network. */
export function feedFor(db: Db, org: Org, now: number, f: FeedFilter = {}): FeedItem[] {
  const items: FeedItem[] = [];
  for (const a of db.applicants) {
    if (isLive(a, now)) {
      const mine = a.picks[org.id];
      if (mine?.stage === "not_now" && !f.shortlist) continue;
      if (f.role && a.role !== f.role) continue;
      const miles = milesFrom(org, a);
      if (f.near && miles !== null && miles > a.travel + 5) continue;
      if (f.shortlist && !(mine && mine.stage !== "not_now")) continue;
      items.push({ kind: "applicant", at: a.createdAt, a, miles, interested: interestedIn(db, a).length, mine, isNew: now - Date.parse(a.createdAt) < 3 * DAY });
    } else if (a.status === "hired" && a.hiredAt && now - Date.parse(a.hiredAt) < 30 * DAY && !f.role && !f.near && !f.shortlist) {
      const by = db.orgs.find((o) => o.id === a.hiredBy && o.kind === "roofer");
      if (by) items.push({ kind: "hired", at: a.hiredAt, a, by });
    }
  }
  return items.sort((x, y) => y.at.localeCompare(x.at));
}

export function feedStats(db: Db, now: number) {
  const live = db.applicants.filter((a) => isLive(a, now));
  return {
    looking: live.length,
    newThisWeek: live.filter((a) => now - Date.parse(a.createdAt) < 7 * DAY).length,
    hired: db.applicants.filter((a) => a.status === "hired" && a.hiredBy && a.hiredBy !== "elsewhere").length,
    apprentices: live.filter((a) => a.role === "apprentice").length,
  };
}

// ---------------- Telling people ----------------

export const applicantLink = (a: Pick<Applicant, "key">) => `${(process.env.PUBLIC_SITE_URL ?? process.env.APP_URL ?? "").replace(/\/+$/, "")}/careers/k/${a.key}`;
const orgName = (o: Org | undefined) => o?.name.replace(/ \(demo\)$/, "") ?? "A roofing company";

function noteFor(db: Db, orgId: string, text: string, href: string, at: string, level: "info" | "action" = "info") {
  db.notifications.unshift({ id: `rc${(++db.counters.id).toString(36)}`, at, orgId, roles: ["owner", "office"], text, href, level, readBy: [] });
}

/** A new application: the roofing companies within reach are told in the app (everyone else still sees it on the feed). */
export function announce(db: Db, a: Applicant, at: string): number {
  const near = nearbyRoofers(db, a);
  for (const o of near) noteFor(db, o.id, `🧑‍🔧 On the network feed: ${shortName(a)}, ${a.town}, looking for ${a.role === "apprentice" ? "an apprenticeship" : a.role === "labourer" ? "labouring work" : "work as a roofer"} (${EXPERIENCE[a.experience].toLowerCase()}).`, `/r/feed/${a.id}`, at);
  return near.length;
}

/** Text (and email) the applicant: the private link always goes with it. Queued: sent once texts are switched on. */
export function tellApplicant(db: Db, a: Applicant, fromOrg: string, text: string, reason: string, at: string, subject?: string) {
  const body = `${text} ${applicantLink(a)}`;
  queueMessage(db, { orgId: fromOrg, channel: "sms", to: a.phone, toName: a.name, body, reason, ref: a.id }, at);
  if (a.email) queueMessage(db, { orgId: fromOrg, channel: "email", to: a.email, toName: a.name, subject: subject ?? "Your roofing application", body, reason, ref: a.id }, at);
}

/** A company moves someone along its own list. Hired takes them off the feed, and everyone involved is told. Mutates db. */
export function setStage(db: Db, a: Applicant, org: Org, stage: Stage | null, by: string, at: string, note?: string) {
  if (stage === null) { delete a.picks[org.id]; return; }
  a.picks[org.id] = { stage, at, by, ...(note !== undefined ? { note } : a.picks[org.id]?.note ? { note: a.picks[org.id].note } : {}) };
  if (stage === "hired") markHired(db, a, org.id, at, `${orgName(org)} has marked you as hired. Congratulations, and welcome to roofing! Your application is now off the network feed.`);
}

/** Off the feed as hired (by a company on the network, or "elsewhere"); other interested companies are told. Mutates db. */
export function markHired(db: Db, a: Applicant, hiredBy: string, at: string, toApplicant?: string) {
  a.status = "hired";
  a.hiredBy = hiredBy;
  a.hiredAt = at;
  a.updatedAt = at;
  const hirer = db.orgs.find((o) => o.id === hiredBy);
  if (toApplicant && hirer) tellApplicant(db, a, hirer.id, toApplicant, "recruitment: hired", at, "Congratulations");
  for (const id of interestedIn(db, a)) {
    if (id === hiredBy) continue;
    noteFor(db, id, `${shortName(a)} has found work${hirer && hirer.kind === "roofer" ? ` with ${orgName(hirer)}` : ""} and is off the feed.`, `/r/feed/${a.id}`, at);
  }
  if (hirer && hirer.kind === "roofer" && !toApplicant) noteFor(db, hirer.id, `🎉 ${shortName(a)} says they've taken your job. Great hire!`, `/r/feed/${a.id}`, at, "action");
}

// ---------------- Daily run ----------------

/**
 * Applications past their 90 days are hidden from the feed and the applicant is told how to renew. Hidden or filled
 * applications untouched for 180 days are deleted with their messages (we keep people's details no longer than needed).
 */
export function automateRecruit(db: Db, now: number): { expired: number; deleted: number; cvFiles: string[] } {
  const at = new Date(now).toISOString();
  let expired = 0;
  for (const a of db.applicants) {
    if (a.status === "open" && Date.parse(a.expiresAt) <= now) {
      a.status = "paused";
      a.updatedAt = at;
      tellApplicant(db, a, "rooflink", `D&G Roof Network: your roofing application has been up for ${OPEN_DAYS} days, so it's now hidden. Still looking? Open it and press "Put it back up":`, "recruitment: expired", at);
      expired++;
    }
  }
  const old = new Set(db.applicants.filter((a) => a.status !== "open" && now - Date.parse(a.updatedAt) > KEEP_DAYS * DAY).map((a) => a.id));
  const cvFiles = old.size ? removeApplicants(db, old) : [];
  return { expired, deleted: old.size, cvFiles };
}

/** Delete applicants and every conversation with them. Mutates db. Returns their CV files, for the caller to delete. */
export function removeApplicants(db: Db, ids: Set<string>): string[] {
  const cvFiles = db.applicants.filter((a) => ids.has(a.id) && a.cv && !a.cv.sample).map((a) => a.cv!.key);
  db.applicants = db.applicants.filter((a) => !ids.has(a.id));
  db.conversations = db.conversations.filter((c) => !((c.a.kind === "applicant" && ids.has(c.a.id)) || (c.b.kind === "applicant" && ids.has(c.b.id))));
  return cvFiles;
}

// ---------------- Demo ----------------

/** The demo's made-up people get a sample CV, drawn from their answers when it's opened (lib/biz/sample-cv.ts). */
export const sampleCv = (name: string, at: string): NonNullable<Applicant["cv"]> => ({ key: "sample", name: `${name} CV (sample).pdf`, kind: "pdf", size: 2400, at, sample: true });
/** Demo data saved before CVs existed: the sample people get theirs (once; anyone who applied for real is left alone). */
export function addSampleCvs(db: Db) {
  for (const a of db.applicants) if (!a.cv && a.key.startsWith("demo-applicant-key-")) a.cv = sampleCv(a.name, a.createdAt);
}

type Sample = Omit<Applicant, "id" | "key" | "createdAt" | "updatedAt" | "expiresAt" | "consentVersion" | "picks" | "status"> & { daysAgo: number };
const SAMPLES: Sample[] = [
  { name: "Ryan Murray", phone: "07700900101", email: "", town: "Dumfries", ageBand: "16-17", role: "apprentice", experience: "none", skills: ["labouring"], tickets: [], hours: "full", start: "now", travel: 20, showPhone: false, daysAgo: 1,
    about: "Left school in the summer and want to learn a proper trade. I've helped my uncle strip a roof and loved being up there. Not scared of heights, early starts or bad weather. Keen to get on a roofing apprenticeship." },
  { name: "Sophie Grant", phone: "07700900102", email: "sophie.grant@example.com", town: "Lockerbie", ageBand: "18-24", role: "apprentice", experience: "none", skills: [], tickets: ["licence"], hours: "full", start: "2weeks", travel: 30, showPhone: false, daysAgo: 3,
    about: "Working in a warehouse but I want to be outdoors and learn a skill for life. I passed my driving test this year and I'm good with my hands. Looking for a company that will train me up properly." },
  { name: "Callum Bell", phone: "07700900103", email: "", town: "Annan", ageBand: "18-24", role: "labourer", experience: "under1", skills: ["labouring", "scaffold", "gutters"], tickets: ["cscs", "licence"], hours: "either", start: "now", travel: 30, showPhone: true, daysAgo: 6,
    about: "8 months labouring for a builder, mostly on extensions, so I know my way round a site. Have my CSCS card and full licence. Happy to fetch, carry and learn, and would like to move into roofing full time." },
  { name: "Aidan Kerr", phone: "07700900104", email: "aidan.kerr@example.com", town: "Castle Douglas", ageBand: "25+", role: "roofer", experience: "3plus", skills: ["slating", "tiling", "lead", "chimneys"], tickets: ["cscs", "licence", "transport", "heights", "nvq"], hours: "full", start: "month", travel: 50, showPhone: true, daysAgo: 9,
    about: "Time-served slater, 9 years on new builds and re-roofs, mostly natural slate and leadwork. SVQ Level 3, own van and tools. Looking for steady work with a good local firm after my current contract finishes." },
  { name: "Darren Little", phone: "07700900105", email: "", town: "Stranraer", ageBand: "25+", role: "roofer", experience: "1to3", skills: ["flat", "gutters", "tiling"], tickets: ["cscs", "licence", "transport"], hours: "full", start: "now", travel: 30, showPhone: false, daysAgo: 14,
    about: "Two years doing GRP and felt flat roofs, plus some tiling. Tidy worker, turn up on time every day. Want to broaden my skills with a company doing pitched roofs too." },
];

/**
 * Demo only, once: five people looking for work, and a hire as network news. The first roofing company has shortlisted
 * one and is already talking to another, so the feed, the inbox and the applicant's own page all have something to show.
 */
export function seedApplicants(db: Db, now: number) {
  const roofers = db.orgs.filter((o) => o.kind === "roofer");
  const first = roofers.find((o) => o.id === "cairn") ?? roofers[0];
  const iso = (days: number, h = 9) => new Date(now - days * DAY + (h - 12) * 3_600_000).toISOString();
  const id = () => `ap${(++db.counters.id).toString(36)}`;
  const key = (n: number) => `demo-applicant-key-${n}-${now.toString(36)}`;
  SAMPLES.forEach((s, i) => {
    const { daysAgo, ...rest } = s;
    db.applicants.push({ ...rest, id: id(), key: key(i), status: "open", createdAt: iso(daysAgo), updatedAt: iso(daysAgo), expiresAt: new Date(now + (OPEN_DAYS - daysAgo) * DAY).toISOString(), consentVersion: RECRUIT_CONSENT_VERSION, picks: {}, cv: sampleCv(rest.name, iso(daysAgo)) });
  });
  if (!first) return;
  const [ryan, , , aidan] = db.applicants.slice(-5);
  const boss = db.users.find((u) => u.orgId === first.id && u.role === "owner");
  ryan.picks[first.id] = { stage: "shortlist", at: iso(0, 8), by: boss?.name ?? "Owner" };
  aidan.picks[first.id] = { stage: "interview", at: iso(2, 15), by: boss?.name ?? "Owner", note: "Call Thursday. Ask about the slate re-roofs in the spring." };
  const me = { kind: "org" as const, id: first.id }, him = { kind: "applicant" as const, id: aidan.id };
  db.conversations.push({ id: `cv${(++db.counters.id).toString(36)}`, a: me, b: him, updatedAt: iso(2, 16), seen: { [`org:${first.id}`]: iso(2, 16), [`applicant:${aidan.id}`]: iso(2, 15) }, messages: [
    { id: `msg${(++db.counters.id).toString(36)}`, at: iso(3, 11), from: me, by: boss?.id ?? "", name: boss?.name ?? "Owner", text: `Hi Aidan, ${boss?.name.split(" ")[0] ?? "the owner"} here at ${orgName(first)}. Saw your application on the network. We've a lot of natural slate work booked for the spring. Fancy a chat?` },
    { id: `msg${(++db.counters.id).toString(36)}`, at: iso(2, 14), from: him, by: aidan.id, name: "Aidan Kerr", text: "Hi, yes definitely. I'm free most evenings after 5, or any time Thursday." },
    { id: `msg${(++db.counters.id).toString(36)}`, at: iso(2, 16), from: me, by: boss?.id ?? "", name: boss?.name ?? "Owner", text: "Thursday at 10 suits. I'll give you a ring then." },
  ] });
  // Network news: someone hired through the feed last week (by another company when there is one)
  const hirer = roofers.find((o) => o.id !== first.id) ?? first;
  const kyle: Applicant = { name: "Kyle Johnstone", phone: "07700900106", email: "", town: hirer.town || "Dumfries", ageBand: "18-24", role: "labourer", experience: "under1", skills: ["labouring"], tickets: ["cscs"], hours: "full", start: "now", travel: 20, showPhone: false,
    about: "Labourer looking for full-time roofing work.", id: id(), key: key(9), status: "hired", hiredBy: hirer.id, hiredAt: iso(6, 17), createdAt: iso(20), updatedAt: iso(6, 17), expiresAt: new Date(now + 70 * DAY).toISOString(), consentVersion: RECRUIT_CONSENT_VERSION,
    picks: { [hirer.id]: { stage: "hired", at: iso(6, 17), by: "Owner" } } };
  db.applicants.push(kyle);
}
