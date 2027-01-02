// The five protections before real firms use the network, and the rules behind them. Pure functions over the Db (no
// I/O), shared by the owner's checklist (/admin/protections), the join flow, homeowner matching and the daily run.
//  1. Terms that say the network connects people: the roofer does the work, the supplier sells the goods.
//  2. Every roofing company's public liability insurance, checked by the system owner before homeowners see it.
//  3. Proper sign-ins: the demo role picker off, texts on (environment settings, read by the page).
//  4. Data protection: the company behind the network, its ICO registration and a privacy contact on the legal page.
//  5. The network business's own insurance (professional indemnity and cyber), with a reminder before it runs out.
import { z } from "zod";
import type { Db, Liability, Org, OwnInsurance, Protections, User } from "../types";

const DAY = 86_400_000;
export const EXPIRY_WARN_DAYS = 30;
/** Public liability cover a company can pick, in £ million. */
export const COVER_OPTIONS = [1, 2, 5, 10] as const;

const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the date the policy ends.");
const platformOf = (db: Db) => db.orgs.find((o) => o.kind === "platform");

/** What a roofing company enters about its public liability insurance (on /start and when it renews). */
export const LiabilityInput = z.object({
  insurer: z.string().trim().min(2, "Enter your insurer's name.").max(60, "Keep the insurer's name under 60 characters."),
  cover: z.coerce.number().refine((n) => (COVER_OPTIONS as readonly number[]).includes(n), "Pick how much cover the policy gives."),
  expires: Day,
});
export type LiabilityValues = z.infer<typeof LiabilityInput>;

/** An expiry date has to be after today and within two years (a typo like 2207 is caught). */
export function expiryProblem(expires: string, now: number): string | null {
  if (expires <= ymd(now)) return "That policy has already ended. Enter the date the current policy ends.";
  if (expires > ymd(now + 2 * 366 * DAY)) return "Policies usually run for a year. Check the end date.";
  return null;
}

export type LiabilityState = "missing" | "unchecked" | "expired" | "expiring" | "ok";
/** Where a company's insurance stands today. Only "ok" and "expiring" (checked and still in date) count as insured. */
export function liabilityState(l: Liability | undefined, now: number): LiabilityState {
  if (!l) return "missing";
  if (l.expires < ymd(now)) return "expired";
  if (!l.checkedAt) return "unchecked";
  return l.expires <= ymd(now + EXPIRY_WARN_DAYS * DAY) ? "expiring" : "ok";
}
export const STATE_LABEL: Record<LiabilityState, string> = {
  missing: "No insurance on file", unchecked: "Waiting for you to check", expired: "Expired", expiring: "Checked: ends soon", ok: "Checked",
};
/** Homeowners are only matched with roofing companies whose insurance the system owner has checked and is in date. */
export const insured = (o: Org, now: number) => ["ok", "expiring"].includes(liabilityState(o.liability, now));

/** A roofing company enters or renews its insurance. It waits for the system owner to check the certificate again. */
export function updateLiability(db: Db, org: Org, v: LiabilityValues, by: User, now: number): { error: string } | Liability {
  if (org.kind !== "roofer") return { error: "Only roofing companies add public liability insurance here." };
  const bad = expiryProblem(v.expires, now);
  if (bad) return { error: bad };
  const at = new Date(now).toISOString();
  org.liability = { insurer: v.insurer, cover: v.cover, expires: v.expires, updatedAt: at, updatedBy: by.id };
  const plat = platformOf(db);
  if (plat) db.notifications.unshift({ id: `pl${(++db.counters.id).toString(36)}`, at, orgId: plat.id, roles: ["platform"], level: "action", readBy: [],
    text: `🛡️ ${org.name} has added its public liability insurance (${v.insurer}, £${v.cover}m, ends ${v.expires}). Check the certificate.`, href: "/admin/protections" });
  return org.liability;
}

/** The system owner has seen the certificate. */
export function checkLiability(db: Db, orgId: string, by: User, now: number): { error: string } | Liability {
  const org = db.orgs.find((o) => o.id === orgId && o.kind === "roofer");
  if (!org) return { error: "That company isn't on the network." };
  const l = org.liability;
  if (!l) return { error: `${org.name} hasn't added its insurance yet.` };
  if (l.expires < ymd(now)) return { error: "That policy has ended. Ask them for the new certificate." };
  l.checkedAt = new Date(now).toISOString(); l.checkedBy = by.id;
  db.notifications.unshift({ id: `pl${(++db.counters.id).toString(36)}`, at: l.checkedAt, orgId: org.id, roles: ["owner"], level: "info", readBy: [],
    text: `🛡️ Your public liability insurance has been checked. Homeowners can now be matched with ${org.short}.`, href: "/r/insurance" });
  return l;
}

/** Daily: a roofing company's owner is told 30 and 7 days before its insurance ends and on the day it lapses (it then
 *  stops being matched with homeowners). The system owner gets the same for the network's own policies. Returns how many. */
export function insuranceReminders(db: Db, now: number): number {
  let n = 0;
  const at = new Date(now).toISOString();
  const left = (d: string) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${ymd(now)}T12:00:00Z`)) / DAY);
  const tell = (orgId: string, roles: User["role"][], text: string, href: string) => {
    db.notifications.unshift({ id: `pr${(++db.counters.id).toString(36)}`, at, orgId, roles, level: "action", readBy: [], text, href }); n++;
  };
  for (const o of db.orgs.filter((x) => x.kind === "roofer" && x.liability)) {
    const d = left(o.liability!.expires);
    if (d === 30 || d === 7) tell(o.id, ["owner"], `🛡️ Your public liability insurance ends in ${d} days. Add the renewal so homeowners can still find you.`, "/r/insurance");
    else if (d === -1) tell(o.id, ["owner"], "🛡️ Your public liability insurance has ended, so homeowners aren't matched with you. Add the renewal.", "/r/insurance");
  }
  const plat = platformOf(db);
  for (const [k, label] of [["pi", "professional indemnity"], ["cyber", "cyber"]] as const) {
    const p = plat?.protections?.insurance?.[k];
    if (!plat || !p) continue;
    const d = left(p.expires);
    if (d === 30 || d === 7 || d === 0) tell(plat.id, ["platform"], `🛡️ The network's ${label} insurance ${d ? `ends in ${d} days` : "ends today"}. Renew it with ${p.insurer}.`, "/admin/protections");
  }
  return n;
}

/** The company behind the network, shown on the legal page (placeholders until it's filled in on /admin/protections). */
export const CompanyInput = z.object({
  name: z.string().trim().min(2, "Enter the registered company name.").max(80),
  number: z.string().trim().toUpperCase().regex(/^(\d{8}|[A-Z]{2}\d{6})$/, "A Companies House number is 8 characters, like 12345678 or SC123456."),
  tradingAs: z.string().trim().max(80).default(""),
  ico: z.string().trim().toUpperCase().regex(/^(Z[A-Z0-9]{7}|[A-Z]{2}\d{6}|\d{8})?$/, "An ICO registration number looks like ZA123456. Leave it empty until you have one.").default(""),
  email: z.string().trim().max(120).refine((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s), "Enter the email people contact about their data."),
  address: z.string().trim().max(200).default(""),
});
export type CompanyValues = z.infer<typeof CompanyInput>;

export const OwnInsuranceInput = z.object({ insurer: z.string().trim().min(2, "Enter the insurer's name.").max(60), expires: Day });

/** The legal page's "who runs this": the saved company, or the placeholders that show it isn't done. */
export function operatorOf(db: Db | null | undefined) {
  const c = db ? platformOf(db)?.protections?.company : undefined;
  return {
    name: "Mark McMahon",
    company: c ? `${c.name}${c.tradingAs ? `, trading as ${c.tradingAs}` : ""} (company number ${c.number})` : "[Company name to be confirmed]",
    email: c?.email ?? "[privacy contact email]",
    ico: c?.ico || "",
    address: c?.address || "",
    filled: !!c,
  };
}

export type CheckItem = { id: string; n: number; title: string; done: boolean; summary: string; todo: string[] };
/** The five protections, worked out from the data and the environment (`env` is passed in so tests stay pure). */
export function protectionChecklist(db: Db, now: number, env: { demoMode: boolean; texts: boolean; email: boolean }, legalVersion: string): CheckItem[] {
  const plat = platformOf(db);
  const p: Protections = plat?.protections ?? {};
  const roofers = db.orgs.filter((o) => o.kind === "roofer");
  const companies = db.orgs.filter((o) => o.kind === "roofer" || o.kind === "supplier");
  const agreed = companies.filter((o) => db.legalAcceptances.some((a) => a.orgId === o.id && a.version === legalVersion && a.consents.sa_dpa)).length;
  const states = roofers.map((o) => liabilityState(o.liability, now));
  const ok = states.filter((s) => s === "ok" || s === "expiring").length;
  const waiting = states.filter((s) => s === "unchecked").length;
  const own = (k: "pi" | "cyber"): OwnInsurance | undefined => { const x = p.insurance?.[k]; return x && x.expires >= ymd(now) ? x : undefined; };
  return [
    { id: "terms", n: 1, title: "Terms that say the network only connects people", done: p.solicitorVersion === legalVersion,
      summary: `Version ${legalVersion}: everyone agrees before using the app. ${agreed} of ${companies.length} companies have accepted this version.`,
      todo: p.solicitorVersion === legalVersion ? [] : ["Have a solicitor read the terms, then tick that it's done."] },
    { id: "insurance", n: 2, title: "Every roofing company's public liability insurance checked", done: roofers.length > 0 && ok === roofers.length,
      summary: `${ok} of ${roofers.length} roofing companies checked and in date${waiting ? `, ${waiting} waiting for you` : ""}. Homeowners are only matched with checked companies.`,
      todo: ok === roofers.length ? [] : ["Check each certificate below. A company without checked insurance isn't shown to homeowners."] },
    { id: "logins", n: 3, title: "Everyone signs in with their own phone", done: !env.demoMode && env.texts,
      summary: env.demoMode ? "The demo is on: anyone can pick a role." : "The demo is off: people sign in with a code texted to their own mobile.",
      todo: [...(env.texts ? [] : ["Connect a text service (Twilio) so sign-in codes can be sent."]), ...(env.email ? [] : ["Connect an email service (Resend) for statements and invoices."]), ...(env.demoMode ? ["Then switch the demo off (DEMO_MODE=off). Do this last, or nobody can get in."] : [])] },
    { id: "data", n: 4, title: "Data protection: who runs the network, registered with the ICO", done: !!p.company?.ico,
      summary: p.company ? `${p.company.name} (${p.company.number})${p.company.ico ? `, ICO ${p.company.ico}` : ", not yet registered with the ICO"}. Privacy notice, consent records, data download and deletion requests are in the app.` : "The privacy notice still shows placeholders for the company name and contact email.",
      todo: [...(p.company ? [] : ["Register the company, then enter its details below."]), ...(p.company?.ico ? [] : ["Pay the ICO data protection fee and add the registration number."])] },
    { id: "own", n: 5, title: "The network's own insurance", done: !!own("pi") && !!own("cyber"),
      summary: [own("pi") ? `Professional indemnity: ${own("pi")!.insurer}, ends ${own("pi")!.expires}` : "No professional indemnity on file", own("cyber") ? `Cyber: ${own("cyber")!.insurer}, ends ${own("cyber")!.expires}` : "no cyber cover on file"].join("; ") + ".",
      todo: own("pi") && own("cyber") ? [] : ["Not required by law for software, but clients may ask for it. Enter the policies below once bought; you're reminded before they end."] },
  ];
}
