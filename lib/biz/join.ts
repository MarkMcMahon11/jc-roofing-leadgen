// Roofing companies asking to join the network. A company fills in /start; the system owner checks it on /admin/join
// and approves (the company, its owner's sign-in by text and its quote page are set up) or declines. Pure functions over
// the Db (no I/O), so the public form, the owner's screen, the daily tidy-up and the tests share them. Texts and emails
// are only queued here: they go out once sending is switched on (lib/deliver.ts).
import { z } from "zod";
import type { Db, JoinRequest, Org, User } from "../types";
import { queueMessage } from "./common";
import { defaultQuotePage } from "../quotepage";
import { normalizePhone, ukDisplay } from "../phone-login";
import { COVER_OPTIONS, expiryProblem } from "./protections";

const DAY = 86_400_000;
export const JOIN_CONSENT_VERSION = "2027-01-02"; // + public liability insurance
export const JOIN_KEEP_DAYS = 90; // a request is deleted this long after it was approved or declined (the company record stays)
export const MAX_PER_CONNECTION_PER_DAY = 3;
export const MAX_PER_HOUR = 30;

import { BRAND_COLOURS } from "./join-labels";
export { BRAND_COLOURS };
const COLOUR_KEYS = Object.keys(BRAND_COLOURS) as [string, ...string[]];

const mobile = z.string().trim().transform((s, ctx) => {
  const p = normalizePhone(s);
  if (!p) { ctx.addIssue({ code: "custom", message: "Enter a UK mobile number, like 07700 900123. We text the sign-in code to it." }); return z.NEVER; }
  return p;
});

/** "DG, CA ml" → ["DG", "CA", "ML"]. Anything that isn't a postcode area (one or two letters) is an error, not dropped. */
const areas = z.string().trim().max(80).transform((s, ctx) => {
  const parts = s.toUpperCase().split(/[\s,;/]+/).filter(Boolean);
  const bad = parts.find((a) => !/^[A-Z]{1,2}$/.test(a));
  if (bad) { ctx.addIssue({ code: "custom", message: `"${bad}" isn't a postcode area. Use the letters at the start of a postcode, like DG or CA.` }); return z.NEVER; }
  const out = [...new Set(parts)].slice(0, 12);
  if (!out.length) { ctx.addIssue({ code: "custom", message: "Enter at least one postcode area you cover, like DG." }); return z.NEVER; }
  return out;
});

/** What a company fills in on /start. Everything is checked here, never trusted from the browser. */
export const JoinForm = z.object({
  company: z.string().trim().min(2, "Enter your company's name.").max(80, "Keep the company name under 80 characters."),
  town: z.string().trim().min(2, "Enter the town you work from.").max(40, "Keep the town under 40 characters."),
  areas,
  owner: z.string().trim().min(2, "Enter your name.").max(60).refine((s) => /\s/.test(s), "Enter your first and last name."),
  phone: mobile,
  email: z.string().trim().max(120).refine((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s), "Enter your email address."),
  color: z.enum(COLOUR_KEYS).default(COLOUR_KEYS[0]),
  suppliers: z.array(z.string().max(40)).max(10).default([]),
  note: z.string().trim().max(500, "Keep it under 500 characters.").default(""),
  insurer: z.string().trim().min(2, "Enter your public liability insurer's name.").max(60, "Keep the insurer's name under 60 characters."),
  cover: z.coerce.number().refine((n) => (COVER_OPTIONS as readonly number[]).includes(n), "Pick how much public liability cover you have."),
  expires: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date your policy ends."),
});
export type JoinInput = z.infer<typeof JoinForm>;

const plain = (s: string) => s.toLowerCase().replace(/\(demo\)/g, "").replace(/\b(ltd|limited|llp)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const GENERIC = new Set(["and", "the", "co", "company", "roofing", "roofers", "roof", "roofs", "services", "contractors", "uk"]);
/** For spotting the same company twice: "Cairn Campbell Roofing Ltd" and "Cairn Campbell" are one company. */
const core = (s: string) => plain(s).split(" ").filter((w) => !GENERIC.has(w)).join(" ") || plain(s);
const sameCompany = (a: string, b: string) => core(a) === core(b);
const platformId = (db: Db) => db.orgs.find((o) => o.kind === "platform")?.id ?? "rooflink";
const firstName = (n: string) => n.trim().split(/\s+/)[0];
const siteUrl = () => (process.env.PUBLIC_SITE_URL ?? process.env.APP_URL ?? "").replace(/\/+$/, "");

function note(db: Db, orgId: string, text: string, href: string, at: string, roles: User["role"][], level: "info" | "action" = "info") {
  db.notifications.unshift({ id: `jn${(++db.counters.id).toString(36)}`, at, orgId, roles, text, href, level, readBy: [] });
}
/** Text the person who asked (and email them): from the network itself. */
function tell(db: Db, r: JoinRequest, body: string, reason: string, subject: string, at: string) {
  const from = platformId(db);
  queueMessage(db, { orgId: from, channel: "sms", to: r.phone, toName: r.owner, body, reason, ref: r.id }, at);
  queueMessage(db, { orgId: from, channel: "email", to: r.email, toName: r.owner, subject, body, reason, ref: r.id }, at);
}

/**
 * A company asks to join. Returns the request, or what's wrong (and which box). Mutates db: the request, a note for
 * the system owner, and a thank-you text to the person who asked.
 */
export function askToJoin(db: Db, v: JoinInput, ipHash: string, now: number): JoinRequest | { error: string; field?: string } {
  const at = new Date(now).toISOString();
  const lapsed = expiryProblem(v.expires, now);
  if (lapsed) return { error: lapsed, field: "expires" };
  if (db.users.some((u) => u.phone === v.phone)) return { error: "This mobile already signs in to D&G Roof Network. Sign in with it instead, or use another mobile.", field: "phone" };
  if (db.joinRequests.some((r) => r.status === "new" && r.phone === v.phone)) return { error: "There's already a request with this mobile. We'll text you once it's been checked.", field: "phone" };
  const same = db.orgs.find((o) => o.kind !== "platform" && sameCompany(o.name, v.company));
  if (same) return { error: `${same.name.replace(/ \(demo\)$/, "")} is already on the network. If it's your company, sign in, or ask its owner to add you to the team.`, field: "company" };
  if (db.joinRequests.filter((r) => r.ipHash === ipHash && now - Date.parse(r.at) < DAY).length >= MAX_PER_CONNECTION_PER_DAY) return { error: "Too many requests from this connection today. Please try again tomorrow." };
  if (db.joinRequests.filter((r) => now - Date.parse(r.at) < 3_600_000).length >= MAX_PER_HOUR) return { error: "We're very busy right now. Please try again in a few minutes." };
  const sups = new Set(db.orgs.filter((o) => o.kind === "supplier").map((o) => o.id));
  const r: JoinRequest = {
    id: `jr${(++db.counters.id).toString(36)}`, at, status: "new",
    company: v.company, town: v.town, areas: v.areas, owner: v.owner, phone: v.phone, email: v.email, color: v.color,
    suppliers: [...new Set(v.suppliers.filter((s) => sups.has(s)))],
    ...(v.note ? { note: v.note } : {}), consentVersion: JOIN_CONSENT_VERSION, ipHash,
    insurance: { insurer: v.insurer, cover: v.cover, expires: v.expires },
  };
  db.joinRequests.unshift(r);
  note(db, platformId(db), `🏠 ${r.company} (${r.town}) is asking to join the network.`, "/admin/join", at, ["platform"], "action");
  tell(db, r, `D&G Roof Network: thanks ${firstName(r.owner)}, we've got ${r.company}'s request to join. We check every company before it goes live, and we'll text you when it's done.`, "join: asked", "Your request to join D&G Roof Network", at);
  return r;
}

/** "Smith & Sons Roofing Ltd" → "smith-sons-roofing", made unique among the companies already on the network. */
export function newOrgId(db: Db, company: string): string {
  const base = plain(company).replace(/ /g, "-").slice(0, 28).replace(/-+$/, "") || "roofer";
  const taken = new Set([...db.orgs.map((o) => o.id), "rooflink", "admin", "demo", "new"]);
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** Job-reference letters from the name ("Smith & Sons Roofing" → "SS"), not used by any other company. */
export function newOrgCode(db: Db, company: string): string {
  const words = plain(company).split(" ").filter((w) => w && !GENERIC.has(w));
  const letters = (words.length ? words : plain(company).split(" ").filter(Boolean)).map((w) => w[0].toUpperCase()).join("") || "R";
  const taken = new Set(db.orgs.map((o) => o.code).filter(Boolean));
  for (const c of [letters.slice(0, 2), letters.slice(0, 3), (words[0] ?? "rf").slice(0, 3).toUpperCase()]) if (c.length >= 2 && !taken.has(c)) return c;
  const two = letters.length >= 2 ? letters.slice(0, 2) : `${letters}R`;
  for (let n = 2; ; n++) if (!taken.has(`${two}${n}`)) return `${two}${n}`;
}

/** The name on screens: "Smith & Sons Roofing Ltd" → "Smith & Sons Roofing" (no Ltd), at most 28 characters. */
export const shortCompany = (company: string) => (company.replace(/\s+(ltd\.?|limited|llp)$/i, "").trim() || company).slice(0, 28).trim();

/**
 * The system owner says yes: the company goes on the network with its owner (signs in with the mobile from the form),
 * its colours, the suppliers it has an account with and a quote page that's off until they check the prices.
 * Mutates db. Returns the new company.
 */
export function approveJoin(db: Db, id: string, by: User, now: number, seenCertificate = false): Org | { error: string } {
  const at = new Date(now).toISOString();
  const r = db.joinRequests.find((x) => x.id === id);
  if (!r) return { error: "That request has gone. It may have been deleted." };
  if (r.status !== "new") return { error: `That request was already ${r.status}.` };
  if (!r.insurance) return { error: "This request has no public liability insurance. Ask them for it, then decline and have them apply again." };
  if (!seenCertificate) return { error: "Tick that you've seen their public liability certificate before approving." };
  if (r.insurance.expires < new Date(now).toISOString().slice(0, 10)) return { error: "Their insurance has ended since they applied. Ask them for the new certificate." };
  if (db.users.some((u) => u.phone === r.phone)) return { error: "That mobile now signs in to another company, so this owner can't be set up with it. Decline the request and ask them to apply with their own mobile." };
  if (db.orgs.some((o) => o.kind !== "platform" && sameCompany(o.name, r.company))) return { error: `A company called ${r.company} is already on the network.` };
  const sups = new Set(db.orgs.filter((o) => o.kind === "supplier").map((o) => o.id));
  const trusted = r.suppliers.filter((s) => sups.has(s));
  const org: Org = {
    id: newOrgId(db, r.company), kind: "roofer", name: r.company, short: shortCompany(r.company), town: r.town, phone: ukDisplay(r.phone),
    color: r.color, code: newOrgCode(db, r.company), trusted, ...(trusted[0] ? { preferred: trusted[0] } : {}),
    quotePage: { ...defaultQuotePage(false), areas: [...r.areas] }, joinedAt: at,
    liability: { ...r.insurance, updatedAt: r.at, checkedAt: at, checkedBy: by.id },
  };
  db.orgs.push(org);
  const uidBase = `${org.id}-owner`;
  const userId = db.users.some((u) => u.id === uidBase) ? `${uidBase}-${(++db.counters.id).toString(36)}` : uidBase;
  db.users.push({ id: userId, orgId: org.id, name: r.owner, role: "owner", phone: r.phone });
  r.status = "approved"; r.decidedAt = at; r.decidedBy = by.id; r.orgId = org.id;
  for (const s of trusted) note(db, s, `🆕 ${org.name} (${org.town}) has joined the network and says it has an account with you. Its orders can now come straight to you.`, "/s/orders", at, ["manager", "counter"]);
  const link = siteUrl() ? ` ${siteUrl()}/login` : "";
  tell(db, r, `D&G Roof Network: welcome ${firstName(r.owner)}! ${org.name} is on the network. Sign in with this mobile and we'll text you a code:${link || " open the app and tap Sign in."}`, "join: approved", `${org.name} is on D&G Roof Network`, at);
  return org;
}

/** The system owner says no (with an optional reason, which goes in the text). Mutates db. */
export function declineJoin(db: Db, id: string, by: User, reason: string, now: number): JoinRequest | { error: string } {
  const at = new Date(now).toISOString();
  const r = db.joinRequests.find((x) => x.id === id);
  if (!r) return { error: "That request has gone. It may have been deleted." };
  if (r.status !== "new") return { error: `That request was already ${r.status}.` };
  const why = reason.trim().slice(0, 300);
  r.status = "declined"; r.decidedAt = at; r.decidedBy = by.id;
  if (why) r.reason = why;
  tell(db, r, `D&G Roof Network: sorry ${firstName(r.owner)}, we can't add ${r.company} to the network just now.${why ? ` ${why.replace(/[.!?]?$/, ".")}` : ""}`, "join: declined", "Your request to join D&G Roof Network", at);
  return r;
}

/** Daily: requests that were approved or declined more than JOIN_KEEP_DAYS ago are deleted. Returns how many. */
export function tidyJoinRequests(db: Db, now: number): number {
  const before = db.joinRequests.length;
  db.joinRequests = db.joinRequests.filter((r) => r.status === "new" || !r.decidedAt || now - Date.parse(r.decidedAt) < JOIN_KEEP_DAYS * DAY);
  return before - db.joinRequests.length;
}

/** A new company's first steps, worked out from what it has done so far (owner's home screen). */
export type SetupStep = { id: string; label: string; hint: string; href: string; done: boolean };
export function setupSteps(db: Db, org: Org): SetupStep[] {
  return [
    { id: "logo", label: "Add your logo", hint: "It goes on your screens, your quotes and the roofer list homeowners see.", href: "/r/brand", done: !!org.logo },
    { id: "quote", label: "Check your prices and switch on your quote page", hint: "Customers get an instant price from your own prices. It starts with typical prices, so check them first.", href: "/r/quote-page", done: !!org.quotePage?.on },
    { id: "team", label: "Add your team", hint: "Crew see their jobs, clock in on site and sign the RAMS.", href: "/r/team", done: db.workers.some((w) => w.rooferId === org.id) },
    { id: "bank", label: "Add your bank details", hint: "They go on your invoices so customers can pay you by transfer.", href: "/r/money", done: !!org.bank },
    { id: "order", label: "Order materials from your supplier", hint: "Straight into their system: no phone calls, and you see when it's on its way.", href: "/r/find", done: db.orders.some((o) => o.rooferId === org.id) },
  ];
}
