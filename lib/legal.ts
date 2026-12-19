// Privacy & legal: the single source of truth for the pop-up, the /legal page, the owner agreement, the staff notice and the records.
// Plain editable constants. Bump LEGAL_VERSION whenever the wording changes: everyone sees the pop-up again and the owner re-accepts.
// Kept free of imports so it can be used on the server, in the browser and in plain Node tests.
// The matching long-form paperwork (Service Agreement, DPA, notices, terms of work) is in Desktop/Clients/JC ROOFING/Cairn Campbell legal pack.

export const LEGAL_VERSION = "2026-12-19";

/** The app operator: builds and runs this app for the business (the processor). */
export const OPERATOR = {
  name: "Mark McMahon",
  company: "Maximus Studios AI",
  email: "maximusstudios.ai@gmail.com",
};

/** The business that uses the app and decides what happens to the data (the controller). */
export const CLIENT_COMPANY = "Cairn Campbell Roofing";

export const LAW = {
  name: "UK GDPR, the Data Protection Act 2018 and the Privacy and Electronic Communications Regulations (PECR)",
  regulator: "Information Commissioner's Office (ICO)",
  regulatorUrl: "https://ico.org.uk",
  complainUrl: "https://ico.org.uk/make-a-complaint/",
  courts: "Scots law applies, and the Scottish courts deal with any dispute.",
};

export const DPO_NOTE = "A small business like this doesn't need a formal Data Protection Officer. Privacy questions go to the contacts above, and we reply within one month.";

// ---- customers (homeowners) ----
export const DATA_WE_HOLD = [
  "Your name, mobile number, email and the property address.",
  "Your answers about the roof and the job, and any photos you choose to add.",
  "Your inspection booking, notes from the visit, quotes, the job, payments and the messages about your enquiry.",
  "If we order materials for your job: the property address, and the name and number of whoever will be on site, go to the builders' merchant so they can deliver. Nothing else.",
  "Your privacy choices: which boxes you ticked, when, and which version of this wording you saw.",
  "Photos taken on a phone can carry the place and time they were taken. We only use them to look at your roof.",
  "To keep the form safe, your internet address for a short time, and anonymous counts of how far people get through the form (no personal details).",
];

export const WHY = [
  "To give you a guide price, contact you about it and book a free inspection, because you asked us to (steps before a contract).",
  "To carry out and guarantee the roofing work, and keep the records the law requires, such as tax records (contract and legal obligation).",
  "Only if you tick the box: occasional offers and seasonal roof-check reminders (consent). You can stop them at any time, and every message tells you how.",
  "To keep the website and the owner's dashboard secure and stop misuse (legitimate interests).",
  "Your name, mobile and email are needed for us to give you a price and reply. Photos and extra details are optional.",
  "Where the law or our insurance needs it, we may also share information with HMRC, our accountant and our insurers.",
  "We don't make decisions about you by automated means alone. The app works out a guide price and checks the postcode is in our area; a person deals with every enquiry and every quote.",
];

// ---- people who work for the business ----
export const STAFF_DATA = [
  "Your name, mobile number, role and start date.",
  "If you drive the vans: driving licence expiry and penalty points. For site work: CSCS card and training expiry dates.",
  "The times you clock in and out (by texting \"in\" or \"out\" on WhatsApp, or recorded by the office), the job you're on, and any change to those times, with who made it and why.",
  "Your day rate, the pay worked out from your hours, and CIS deductions if you're a subcontractor. Only the owner sees money figures. They're never sent to you or anyone else on WhatsApp.",
  "Messages you send to the business WhatsApp line (once it's switched on).",
  "The van you drive, and any fine or parking notice on a van on a day you were driving it.",
];

export const STAFF_WHY = [
  "To pay you correctly and meet HMRC rules for PAYE and the Construction Industry Scheme (contract and legal obligation).",
  "To keep everyone safe on site and on the road: licence, card and training checks, rest breaks and long-day warnings (legal obligation and legitimate interests).",
  "To deal fairly with fines, van costs and damage (legitimate interests). Where your contract allows, a fine from your driving may be recharged to you.",
  "Licence points and driving fines can count as information about offences. We hold them only to check you can drive the vans legally and to deal with fines, under the conditions the Data Protection Act 2018 sets, and only the owner sees them.",
];

export const NO_TRACKING = "We don't track your location. The app has no GPS: your hours come only from the times you or the office record.";

/** One line sent once to each team member on WhatsApp, the first time they use the clock-in line. */
export const staffNoticeLine = (siteUrl: string) =>
  `Privacy: your hours are recorded so you're paid right. We don't track your location. How we use your info: ${siteUrl}/legal#staff`;

// ---- suppliers ----
export const SUPPLIER_DATA = "The business contact details of the builders' merchants we order from (name, phone, email, address, usually from their own website or public listings), the orders we send and their replies. Each delivery request includes the site address and, if given, an on-site contact name and number so the driver can find the site.";

// ---- storage, sharing, retention, cookies ----
export const WHERE_STORED =
  "Our database is in London, UK (Supabase). The website is hosted by Vercel. When you type an address, the search goes to free address services (Photon, in Germany, and postcodes.io, in the UK). Maps on the owner's screens load map images from Esri (USA) and OpenStreetMap. Transfers to the EU rely on the UK's adequacy rules; transfers to the USA rely on the UK–US data bridge or the ICO's international data transfer addendum.";

export const RETENTION = [
  "Enquiries with no inspection booked: deleted automatically after 6 months.",
  "Enquiries with an inspection but no job: deleted automatically after 24 months.",
  "Customers whose job went ahead: kept for 6 years after the work, or longer if your guarantee runs longer, for guarantees, insurance and tax.",
  "Staff hours, pay and CIS records: 6 years after the end of the tax year (HMRC requires at least 3).",
  "Staff licence, card and training details: while you work for us, then 1 year.",
  "Messages on the business WhatsApp line (once it's switched on): 90 days.",
  "Materials orders, which include the site address: 24 months from the order.",
  "Records of privacy choices and privacy requests: 6 years, as proof of what was agreed and done.",
  "Vans, costs and fines: 6 years, as business accounts.",
  "Photos and messages about an enquiry are deleted with it.",
  "While you fill in the quote form, your answers stay in this browser tab only (so a refresh doesn't lose them) until you press the button to get your price.",
];

export type Subprocessor = { name: string; purpose: string; location: string; status?: "off" };
export const SUBPROCESSORS: Subprocessor[] = [
  { name: "Vercel", purpose: "Website and app hosting", location: "USA company; UK/EU and global servers" },
  { name: "Supabase", purpose: "Database", location: "London, UK" },
  { name: "Photon (Komoot)", purpose: "Address search while you type", location: "Germany" },
  { name: "postcodes.io", purpose: "Postcode look-up", location: "UK" },
  { name: "Esri", purpose: "Map images on the owner's screens", location: "USA" },
  { name: "OpenStreetMap", purpose: "Map images and address data", location: "UK / EU" },
  { name: "Meta (WhatsApp Business)", purpose: "Messages with staff, suppliers and customers", location: "Ireland / USA", status: "off" },
  { name: "Twilio", purpose: "Text messages", location: "USA / Ireland", status: "off" },
  { name: "Resend", purpose: "Emails", location: "USA / EU", status: "off" },
  { name: "Anthropic", purpose: "Optional AI help (photo reads, the assistant)", location: "USA", status: "off" },
  { name: "Google Maps", purpose: "Address search and roof measuring", location: "USA / global", status: "off" },
  { name: "Calendly", purpose: "Online inspection booking", location: "USA", status: "off" },
];
export const SWITCHED_OFF_NOTE = "Services marked \"switched off\" are built in but don't receive any data. We'll update this page, and tell the business first, before any of them is switched on.";

export const COOKIES =
  "We only use what the site needs to work: a secure sign-in cookie for the owner's dashboard, your light or dark display choice there, and this browser's own storage to remember your privacy choices (with a random id for this browser, so your choices can be shown back to you) and your progress through the quote form. No advertising or analytics cookies, and no tracking across other websites. Because these are strictly necessary, the site doesn't need a cookie banner.";

export const RIGHTS = [
  "See the information we hold about you and get a copy of it.",
  "Have it corrected if it's wrong, or deleted.",
  "Object to, or ask us to limit, how we use it.",
  "Withdraw any consent at any time (it doesn't affect what was done before).",
  "Get the details you gave us in a format you can take elsewhere.",
  "Complain to the Information Commissioner's Office (ICO) if you're unhappy with how we handle it.",
];

export const NEVER_SOLD = "We never sell your information, and we only use it as this notice explains.";

// ---- terms ----
export const TERMS = [
  "Prices on this website are guide prices, not quotes. Your written quote follows a free, no-obligation inspection.",
  "Booking an inspection doesn't commit you to anything.",
  "Please give accurate details, use only your own (or with permission), and don't misuse the form or send automated requests.",
  "This site is for adults (18 or over).",
  "Your rights under consumer law, including the Consumer Rights Act 2015, aren't affected by anything here.",
  "If you're unhappy with our work, please tell us first so we can put it right. You can also get free, independent consumer advice from Advice Direct Scotland (consumeradvice.scot).",
  `This site is run for ${CLIENT_COMPANY} by ${OPERATOR.company}. ${LAW.courts}`,
];

export const WORK_TERMS = [
  "Every job is agreed in writing first: what's included, the price, any deposit for materials and when payment is due.",
  "Extra work (for example rotten timbers found when the roof is opened) is priced and agreed with you before it's done.",
  "Weather can move start dates; we'll keep you updated.",
  "Workmanship and manufacturer guarantees are set out in your written quote.",
];

export const CANCELLATION = [
  "If you agree a job with us at your home, or by phone, email or online, you can cancel within 14 days of agreeing, without giving a reason. You'll get a cancellation form with your written quote.",
  "We don't start inside those 14 days unless you ask us to in writing. If you do and then cancel, you pay a fair share for the work already done. Once the work is finished at your request, it can no longer be cancelled.",
  "Urgent repairs you call us out for aren't covered by the 14 days, but any extra work we agree on that visit is.",
  "Any refund is paid within 14 days of you telling us you're cancelling.",
];

// ---- consents ----
export type Role = "homeowner" | "owner";
export type Consent = { id: string; label: string; required: boolean; roles?: Role[] };

export const CONSENTS: Consent[] = [
  { id: "privacy", label: "I've read the privacy notice.", required: true },
  { id: "adult", label: "I'm 18 or over, and I own this property or have the owner's permission to arrange work on it.", required: true, roles: ["homeowner"] },
  { id: "marketing", label: `Occasional offers and roof-check reminders from ${CLIENT_COMPANY} by email or text.`, required: false, roles: ["homeowner"] },
];
export const requiredCount = (role: Role = "homeowner") => CONSENTS.filter((c) => c.required && (!c.roles || c.roles.includes(role))).length;

/** Owner only: accepting the Service Agreement and Data Processing Agreement on behalf of the business. */
export const AGREEMENT_ID = "agreement";
export const agreementLabel = (company = CLIENT_COMPANY, version = LEGAL_VERSION) =>
  `On behalf of ${company}, I accept the Service Agreement and Data Processing Agreement (version ${version}).`;

export const AGREEMENT_POINTS = [
  `${CLIENT_COMPANY} decides how customers' and staff's data is used (the controller). ${OPERATOR.company} runs the app and handles the data only on ${CLIENT_COMPANY}'s instructions (the processor).`,
  "Data is kept confidential and secure: encrypted connections, a signed-in owner area, money figures for the owner only, and the database in the UK.",
  `Services that handle data are listed on the Legal & privacy page. ${CLIENT_COMPANY} is told before a new one is added or a switched-off one is switched on, and can object.`,
  "The operator helps answer people's privacy requests and reports any data breach without undue delay.",
  `Prices, quotes, the roofing work, staff pay and tax returns are ${CLIENT_COMPANY}'s responsibility. The app's guide prices, hours, pay, CIS and Money watch figures are aids to be checked, not advice.`,
  "Keep the sign-in private and replace the starting password. The operator's liability is limited as set out in the Service Agreement.",
  `${CLIENT_COMPANY} owns its data and can have a full copy at any time. When the service ends, the data is returned or deleted, as it chooses.`,
];

export const STORAGE_KEY = "cairn-roofing-legal-accepted";
/** For the owner's screens only (the public pages don't carry it). */
export const DRAFT_NOTE = "Have a Scottish solicitor check this wording before relying on it. The full paperwork is in the legal pack.";

export type Consents = Record<string, boolean>;
export type Acceptance = { version: string; at: string; consents: Consents };

export const consentsFor = (role: Role) => CONSENTS.filter((c) => !c.roles || c.roles.includes(role));

/** Starting state for the checkboxes: everything unticked (optional consents default OFF). */
export const defaultConsents = (role: Role = "homeowner"): Consents => {
  const out: Consents = {};
  for (const c of consentsFor(role)) out[c.id] = false;
  if (role === "owner") out[AGREEMENT_ID] = false;
  return out;
};

/** All required boxes ticked (for an owner, also the agreement on behalf of the business). */
export function requiredMet(consents: Consents, role: Role = "homeowner"): boolean {
  if (role === "owner" && consents[AGREEMENT_ID] !== true) return false;
  return consentsFor(role).every((c) => !c.required || consents[c.id] === true);
}

/** Keep only known consent ids with true/false values (anything else from the outside is dropped). */
export function cleanConsents(raw: unknown, role: Role = "homeowner"): Consents | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: Consents = {};
  const ids = consentsFor(role).map((c) => c.id);
  if (role === "owner") ids.push(AGREEMENT_ID);
  for (const id of ids) out[id] = r[id] === true;
  return out;
}

/** Parse what was stored in the browser. Returns null if it's missing, damaged or not a real acceptance. */
export function parseAcceptance(raw: unknown, role: Role = "homeowner"): Acceptance | null {
  let v = raw;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (!v || typeof v !== "object") return null;
  const a = v as Record<string, unknown>;
  if (typeof a.version !== "string" || typeof a.at !== "string") return null;
  const consents = cleanConsents(a.consents, role);
  if (!consents || !requiredMet(consents, role)) return null;
  return { version: a.version, at: a.at, consents };
}

/** Show the pop-up? Yes if nothing valid is stored, or it was for an older version of the wording. */
export function needsAcceptance(stored: unknown, version = LEGAL_VERSION, role: Role = "homeowner"): boolean {
  const a = parseAcceptance(stored, role);
  return !a || a.version !== version;
}

/** Build the record to keep. Throws if a required box is missing, so nothing half-agreed is ever saved. */
export function makeAcceptance(consents: Consents, role: Role = "homeowner", now = new Date()): Acceptance {
  const clean = cleanConsents(consents, role) ?? {};
  if (!requiredMet(clean, role)) throw new Error("Required consents are missing");
  return { version: LEGAL_VERSION, at: now.toISOString(), consents: clean };
}

// ---- server-side records (stored in the "legal" document next to the leads) ----
export type LegalRecord = {
  id: string;
  kind: "acceptance" | "choices";
  userId: string; // anonymous device id for homeowners, "owner" for the signed-in owner
  role: Role;
  company: string;
  name?: string; // the owner's typed full name (their signature)
  version: string;
  consents: Consents;
  at: string;
  userAgent: string;
};
export type PrivacyRequest = { id: string; userId: string; kind?: "delete" | "copy" | "correct" | "stop" | "other"; contact: string; note: string; at: string; status: "open" | "done"; doneAt?: string };
/** @deprecated old name, kept so older records still read */
export type DeletionRequest = PrivacyRequest;
export type LegalDoc = { rev: number; records: LegalRecord[]; requests: PrivacyRequest[] };
export const emptyLegalDoc = (): LegalDoc => ({ rev: 0, records: [], requests: [] });

/**
 * UK GDPR gives one calendar month from the day a request arrives: 3 March → 3 April. When the next month has no such
 * day, it's that month's last day (31 January → 28 or 29 February).
 */
export function requestDue(r: Pick<PrivacyRequest, "at">): string {
  const d = new Date(r.at);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds())).toISOString();
}

/** The owner's current acceptance of the agreement (latest one for this version), if any. */
export const ownerAcceptance = (doc: LegalDoc, version = LEGAL_VERSION) =>
  doc.records.find((r) => r.role === "owner" && r.version === version && r.consents[AGREEMENT_ID] === true) ?? null;

export const shortUA = (ua: string | null) => (ua ?? "").replace(/\s+/g, " ").slice(0, 120);
