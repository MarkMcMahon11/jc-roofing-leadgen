// Privacy & legal: the one place to edit wording, version, sub-processors and consents.
// Plain constants and pure helpers only, so both the browser pop-up and the server can import this file.
// Bumping LEGAL_VERSION makes everyone see the "Your privacy & our agreement" pop-up again.
import type { Role } from "./types";

export const APP_NAME = "D&G Roof Network OS";
export const LEGAL_VERSION = "2027-01-02"; // + the network only connects people; roofers must be insured
/** Where this device remembers its acceptance: { version, at, consents }. */
export const LEGAL_STORAGE_KEY = "rooflink-legal-accepted";
/** Fired on window when someone accepts, so other pop-ups (the to-do list) can follow. */
export const LEGAL_EVENT = "rooflink-legal-accepted";

// TODO(Mark): fill in the bracketed placeholders before go-live.
export const OPERATOR = {
  name: "Mark McMahon",
  company: "[Company name to be confirmed]",
  email: "[privacy contact email]",
  dpo: "[Data Protection Officer name]",
};

export const LAW = {
  name: "UK GDPR and the Data Protection Act 2018",
  regulator: "Information Commissioner's Office (ICO)",
  regulatorUrl: "https://ico.org.uk",
  complainUrl: "https://ico.org.uk/make-a-complaint/",
};

export const DATA_WE_HOLD = [
  "Staff of roofing companies and builders' merchants: name, role, phone, the company you work for, what you do in the app (orders, approvals, deliveries).",
  "Crew and drivers: clock-in times and hours worked, and your location only at the moment you clock in or tap “Share my location” during a delivery.",
  "Homeowners (customers of roofing companies): name, phone, email, address, job details and job photos, entered by their roofer.",
  "Delivery records: who signed for goods, proof-of-delivery photos and times.",
  "People applying for roofing work (16 or over): name, mobile, optional email, town, age band, experience, skills, what you wrote and your CV, shared with the roofing companies on the network so they can message you (the CV can only be opened by their owners and office staff). Your number is shown to them only if you say so. Applications come off the feed after 90 days unless you renew, and are deleted 180 days after the last change (with the CV), or straight away when you delete it.",
  "Roofing companies asking to join the network: company name, town, postcode areas, the owner's name, mobile and email, the suppliers they say they have an account with and anything they wrote. Only the system owner sees a request. It is deleted 90 days after it is approved or declined; an approved company's details then carry on as its company record.",
  "Technical data: a session cookie that keeps you signed in, and what this device remembers (theme, pop-ups dismissed, this agreement).",
];

export const WHY = [
  "To run the service your company signed up for: orders, picking, deliveries, stock, jobs, timesheets and invoices (contract / legitimate interests).",
  "To keep people safe and meet legal duties: site safety records, RAMS sign-off, waste transfer notes, accounting records (legal obligation).",
  "To show the roofer and the yard where a delivery or crew is, only when location is shared (legitimate interests, with your agreement).",
  "To put a job application in front of roofing companies and let them message the applicant (consent, given when applying, which you can withdraw by deleting the application).",
  "To check a roofing company that asks to join before it goes on the network, and to text and email its owner about the decision (steps you ask for before a contract, and legitimate interests in keeping the network to real roofing companies).",
  "Product news and tips from D&G Roof Network, only if you tick the box (consent, which you can withdraw at any time).",
];

export const WHERE_STORED = "In the UK: the database is hosted by Supabase in London and the app runs on Vercel's London region (lhr1). Some sub-processors below are outside the UK; where they are, we rely on UK adequacy regulations or the UK International Data Transfer Addendum.";
export const RETENTION = "We keep company records for as long as your company uses D&G Roof Network, plus 6 years for accounting and safety records. Location points are kept with the delivery or timesheet they belong to. Ask us to delete anything you think we no longer need.";
export const NEVER_SOLD = "We never sell your data and never use it for advertising.";

export type Subprocessor = { name: string; purpose: string; location: string };
export const SUBPROCESSORS: Subprocessor[] = [
  { name: "Vercel", purpose: "Hosting the app", location: "London region (lhr1); US/EU edge network" },
  { name: "Supabase", purpose: "Database", location: "London, UK" },
  { name: "Anthropic", purpose: "AI photo and table import (reading price lists, delivery notes) — only when switched on", location: "US" },
  { name: "WhatsApp / SMS provider (Twilio or Meta)", purpose: "Sending texts and WhatsApp messages (planned)", location: "US / EU" },
  { name: "OSRM", purpose: "Road routes and drive times", location: "EU" },
  { name: "Open-Meteo, RainViewer, NASA GIBS", purpose: "Weather forecasts and maps — no personal data, only job-site locations for forecasts", location: "EU / US" },
  { name: "OpenStreetMap", purpose: "Map tiles", location: "EU / UK" },
];

export const RIGHTS = [
  "See the data we hold about you, and get a copy (“Download my data” below).",
  "Have wrong data corrected.",
  "Ask us to delete your data, or to stop or limit using it.",
  "Object to how we use it, and withdraw any consent you gave at any time.",
  "Take your data to another service (data portability).",
  "Complain to the ICO if you are unhappy with how we handle your data.",
];

export const TERMS = [
  "D&G Roof Network is a platform that connects homeowners, roofing companies and builders' merchants. It doesn't do roofing work, sell materials or give advice on either.",
  "Each roofing company does its own work under its own contract with the homeowner, sets its own prices and is responsible for its workmanship, guarantees and safety on site.",
  "Each supplier sells its own goods at its own prices and is responsible for what it delivers. Questions about an order or a statement are between the supplier and the roofing company.",
  "Payments go directly between the people involved, by bank transfer. D&G Roof Network never holds anyone's money.",
  "Every roofing company must keep public liability insurance in date. We check the certificate before homeowners are matched with a company and stop matching when it ends, but we don't guarantee any company's work.",
  "Quotes, materials lists and 3D roofs in the app are estimates to help, not a survey. The roofing company confirms the price and the work with the homeowner.",
  "Use D&G Roof Network only for your company's work and keep your sign-in to yourself.",
  "Enter information that is accurate; your company is responsible for what its people enter.",
  "Don't try to access another company's data or disrupt the service.",
  "The service is provided as described; we fix problems as quickly as we can but can't guarantee it is never interrupted.",
  "Nothing in these terms limits liability that can't be limited by law, or your rights as a consumer.",
  "We may update these terms; when we do, you'll be asked to agree again.",
];

export const SA_DPA_POINTS = [
  "Your company is the controller of its customers' and staff data; D&G Roof Network processes it only on your instructions (Article 28 UK GDPR).",
  "We keep it confidential, secure and in the UK where possible, and only use the sub-processors listed below.",
  "We tell you without undue delay about any personal data breach.",
  "We help you answer requests from people exercising their rights.",
  "When you leave, we return or delete your data (except what the law says we must keep).",
];

/** Roles that accept the Service Agreement and DPA on behalf of their company. */
export const COMPANY_ROLES: Role[] = ["owner", "office", "manager", "platform"];
export const LOCATION_ROLES: Role[] = ["crew", "driver"];

export type Consent = { id: string; label: string; required: boolean; roles?: Role[] };
export const CONSENTS: Consent[] = [
  { id: "privacy", label: "I've read the privacy notice.", required: true },
  { id: "sa_dpa", label: "On behalf of {company}, I accept the Service Agreement and Data Processing Agreement (version {version}).", required: true, roles: COMPANY_ROLES },
  { id: "location", label: "I understand my location is only shared when I clock in or tap “Share my location” during deliveries.", required: true, roles: LOCATION_ROLES },
  { id: "news", label: "Product news and tips from D&G Roof Network (optional).", required: false },
];

export type Saved = { version: string; at: string; consents: Record<string, boolean> };

/** Consents that apply to someone with this role (no role = not signed in yet: only the general ones). */
export const consentsFor = (role?: Role | null) => CONSENTS.filter((c) => !c.roles || (role ? c.roles.includes(role) : false));

export const consentLabel = (c: Consent, company?: string) => c.label.replace("{company}", company || "my company").replace("{version}", LEGAL_VERSION);

/** True when every required consent for this role is ticked. */
export const requiredDone = (consents: Record<string, boolean>, role?: Role | null) => consentsFor(role).every((c) => !c.required || consents[c.id] === true);

/** Has this device already accepted the current version, with every required tick for this role? */
export function isAccepted(saved: Saved | null | undefined, role?: Role | null, version = LEGAL_VERSION): boolean {
  return !!saved && saved.version === version && !!saved.consents && requiredDone(saved.consents, role);
}

/** Start state for the pop-up: required boxes unticked, optional boxes off unless already chosen for this version. */
export function initialConsents(role?: Role | null, saved?: Saved | null): Record<string, boolean> {
  const keep = saved?.version === LEGAL_VERSION ? saved.consents ?? {} : {};
  return Object.fromEntries(consentsFor(role).map((c) => [c.id, keep[c.id] === true]));
}

/** Only known consent ids with boolean values survive (server-side check of what the browser sent). */
export function cleanConsents(v: unknown): Record<string, boolean> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, boolean> = {};
  for (const c of CONSENTS) {
    const x = (v as Record<string, unknown>)[c.id];
    if (x === undefined) continue;
    if (typeof x !== "boolean") return null;
    out[c.id] = x;
  }
  return out;
}

export function readSaved(): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(LEGAL_STORAGE_KEY) ?? "null");
    return v && typeof v === "object" && typeof v.version === "string" ? (v as Saved) : null;
  } catch {
    return null;
  }
}
export function writeSaved(s: Saved) {
  try { localStorage.setItem(LEGAL_STORAGE_KEY, JSON.stringify(s)); } catch { /* private mode: accepted for this visit only */ }
  try { window.dispatchEvent(new CustomEvent(LEGAL_EVENT)); } catch { /* not in a browser */ }
}
