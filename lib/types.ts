import type { HouseSpec } from "./roof3d";
import type { TakeoffInput } from "./biz/takeoff";
import type { ScaffoldInput } from "./biz/scaffold";
// The whole network is one document (`Db`): roofing companies, suppliers, their people, the supplier's catalogue,
// an append-only stock ledger, orders between them, restock purchase orders and notifications.
// On-hand stock is never stored: it is the sum of the ledger per (supplier, sku).

export type OrgKind = "roofer" | "supplier" | "platform";
export type Org = {
  id: string; kind: OrgKind; name: string; short: string; town: string; phone: string; color: string;
  code?: string; // supplier: order-number prefix, e.g. "HR" → HR-1042. Roofer: job-reference prefix, e.g. "CC" → CC-512
  preferred?: string; // roofer's usual supplier (pre-selected when ordering)
  trusted?: string[]; // roofer's trusted suppliers (account holders): ordered from first, shown first
  logo?: CompanyLogo; // the company's own logo, fitted by the logo assistant
  accent?: string; // second brand colour (e.g. Healeys: blue with a touch of red)
  quotePage?: QuotePage; // roofer's own public instant-quote page (/quote/<id>) — see lib/quotepage.ts
  crewDayTexts?: boolean; // roofer: each morning, crew get their job for today / tomorrow and the owner a briefing (lib/biz/crewday.ts)
  bank?: BankDetails; // shown on invoices and trade statements so customers can pay by transfer
  cisRef?: string; // roofer: employer (PAYE) reference on CIS payment and deduction statements, e.g. 123/AB45678
  terms?: number; // supplier: days a roofing company has to pay a monthly trade statement (default 30)
  statementsDone?: string; // supplier: last month (YYYY-MM) the daily run made draft statements for, so it only does it once
  sage?: SageSettings; // supplier: codes for the Sage export (lib/biz/sage.ts)
  joinedAt?: string; // signed itself up at /start and was approved then: its home screen shows "Getting started" (lib/biz/join.ts)
  setupHidden?: boolean; // the owner hid "Getting started"
  liability?: Liability; // roofer: public liability insurance; homeowners are only matched once the system owner has checked it (lib/biz/protections.ts)
  protections?: Protections; // platform only: the checklist before real firms join (/admin/protections)
};

/** A roofing company's public liability insurance. `checkedAt` is set when the system owner has seen the certificate;
 *  entering a renewal clears it, so the new certificate is checked too. */
export type Liability = { insurer: string; cover: number /* £ million */; expires: string /* YYYY-MM-DD */; updatedAt: string; updatedBy?: string; checkedAt?: string; checkedBy?: string };
/** One of the network business's own policies (professional indemnity, cyber). */
export type OwnInsurance = { insurer: string; expires: string; at: string };
export type Protections = {
  company?: { name: string; number: string; tradingAs: string; ico: string; email: string; address: string; at: string };
  insurance?: { pi?: OwnInsurance; cyber?: OwnInsurance };
  solicitorCheckedAt?: string; // the system owner ticked that a solicitor has read the current terms
  solicitorVersion?: string; // … of this terms version
};

/** A roofing company asking to join from /start. The system owner checks it, then approves or declines (lib/biz/join.ts). */
export type JoinRequest = {
  id: string; at: string; status: "new" | "approved" | "declined";
  company: string; town: string; areas: string[]; owner: string; phone: string; email: string; color: string;
  suppliers: string[]; // suppliers on the network the company says it has an account with
  note?: string; consentVersion: string; ipHash: string;
  insurance?: { insurer: string; cover: number; expires: string }; // public liability, as they entered it
  decidedAt?: string; decidedBy?: string; orgId?: string; reason?: string;
};

/** Supplier: the codes its Sage accounts use, so statements and payments import straight in (lib/biz/sage.ts). */
export type SageSettings = {
  sales?: string; // nominal code statements are posted to (Sage default 4000, Sales)
  bank?: string; // nominal code payments go into (Sage default 1200, Bank current account)
  refs?: Record<string, string>; // roofing company id → its customer account reference in Sage (up to 8 letters / numbers)
};

/** Where customers send a bank transfer. Kept on the company and printed on its invoices and statements. */
export type BankDetails = { name: string; sortCode: string; account: string };

/** A roofer's own instant-quote page: their prices, the area they cover and how far ahead they're booked. */
export type QuotePage = {
  on: boolean; // page is public
  paused?: boolean; // fully booked: customers still get a price but join the waiting list (no inspection booking)
  minJobValue: number; // £, smallest new-roof job
  areas: string[]; // postcode areas covered, e.g. ["DG"]
  weeksBacklog: number; // weeks until a crew is free for big jobs (new roofs, flat roofs, solar)
  quickJobWeeks: number; // … for small jobs (repairs, gutters, chimneys)
  prices: QuotePrices;
  materials: QuoteMaterial[];
  updatedAt?: string; by?: string;
};
export type QuotePrices = {
  repairMin: number; flatRatePerM2: number; flatMin: number; gutterCleanFrom: number; gutterReplacePerM: number;
  fasciaPerM: number; chimneyEach: number; chimneyFullExtra: number; chimneyAccess: number; solarPerKw: number;
};
export type QuoteMaterial = { id: string; label: string; blurb: string; colours: string[]; ratePerM2: number; kind: "slate" | "tile" };
/** What a customer told a roofer's quote page, and the instant price range it gave them. */
export type PageEstimate = {
  service: string; // lib/quotepage SERVICE_IDS
  details: string; // one line, e.g. "Natural slate (Blue-grey)"
  propertyType: string; homeAge: string; listed: string; urgency: "urgent" | "3-months" | "pricing"; postcode: string;
  low?: number; high?: number; basis: string; noPrice?: boolean; roofM2?: number; measured?: boolean; // measured: from the air
  material?: string; // new roof: the material id on the roofer's quote page
  sizedBy?: "customer"; // new roof: the roof size came from the customer's own measurements (see lib/roof3d.ts)
  earliestStart: string; // YYYY-MM-DD
  inArea: boolean; waitlist?: boolean;
};
/** A company logo after auto-fit: cleaned PNG (≤ 320 px), its shape, and the plate it needs to read on the header. */
export type CompanyLogo = { src: string; aspect: number; plate: "none" | "light" | "dark"; scale: number; updatedAt: string; by: string };

export type RooferRole = "owner" | "office" | "crew";
export type SupplierRole = "manager" | "counter" | "yard" | "driver";
export type Role = RooferRole | SupplierRole | "platform";
export type User = { id: string; orgId: string; name: string; role: Role; workerId?: string; phone?: string }; // workerId: an employee's own account, linked to their crew record; phone: mobile for sign-in by text code (+44…)

export type Product = {
  sku: string;
  supplierId: string;
  name: string;
  category: string;
  unit: string; // what one counts: "slate", "roll", "length", "bag" ...
  price: number; // £ per unit, trade, ex VAT
  location: string; // yard bay / shelf
  minLevel: number; // never let available stock fall below this
  leadDays: number; // days from ordering to arriving in the yard
  restockPack: number; // the manufacturer sells in multiples of this
  vendor: string; // who the supplier buys it from
  active: boolean;
};

export type MovementKind = "opening" | "receive" | "dispatch" | "adjust" | "count" | "return";
export type Movement = {
  id: string;
  at: string; // ISO
  supplierId: string;
  sku: string;
  qty: number; // + into the yard, - out of it
  kind: MovementKind;
  ref?: string; // order or purchase order id
  by: string; // user id
  note?: string;
};

export type OrderStatus = "submitted" | "accepted" | "picking" | "ready" | "dispatched" | "delivered" | "collected" | "cancelled";
export type Channel = "app" | "phone" | "counter" | "email";

export type OrderLine = {
  sku: string;
  qty: number; // what the roofer asked for
  picked?: number; // what the yard actually put aside (set when ticked in the pick list)
  pickedBy?: string;
  shortReason?: string; // required when picked < qty
  sub?: { sku: string; qty: number; status: "proposed" | "approved" | "declined"; note?: string }; // substitute offered by the supplier
  received?: number; // what the roofer confirmed arrived
};

export type OrderEvent = { at: string; by: string; kind: string; text: string };

export type Order = {
  id: string; // e.g. HR-1042
  jobId?: string; // the roofing company's job this order is for
  supplierId: string;
  rooferId: string;
  placedBy: string; // user id (roofer staff, or supplier counter staff for phone orders)
  channel: Channel;
  jobRef: string;
  siteAddress: string;
  fulfilment: "delivery" | "collect";
  neededBy: string; // YYYY-MM-DD
  window: "am" | "pm" | "any";
  notes: string;
  status: OrderStatus;
  lines: OrderLine[];
  events: OrderEvent[];
  createdAt: string;
  updatedAt: string;
  van?: string;
  pickerId?: string; driverId?: string; // supplier staff assigned to pick it / drive it
  podName?: string; // proof of delivery: who signed for it
  podPhoto?: string; // proof of delivery photo (storage key), taken by the driver
  podAt?: string;
  handover?: Signoff; // signed for on delivery (driver's phone) or at the counter on collection
  roofReceived?: { at: string; by: string; name: string; allGood: boolean; note?: string; role?: string; sig?: string }; // roofer's crew confirmed they took it on site (supplier yard / manager then signs it off as delivered)
  track?: { lat: number; lng: number; at: string; by: string }; // driver's last shared GPS position while out for delivery
  receipt?: { at: string; by: string; allGood: boolean; note?: string };
  issue?: { open: boolean; text: string; at: string; resolvedAt?: string; resolution?: string };
};

export type PurchaseOrder = {
  id: string; // PO-2001
  supplierId: string;
  vendor: string;
  lines: { sku: string; qty: number; received?: number }[];
  status: "draft" | "sent" | "received" | "cancelled";
  // While "sent": where the delivery from the manufacturer has got to
  stage?: "ordered" | "confirmed" | "on_the_way";
  confirmedAt?: string;
  dispatchedAt?: string; // lorry left the manufacturer's depot
  etaAt?: string; // arrival time the manufacturer / haulier gave (ISO)
  haulier?: string;
  vehicle?: string; // lorry reg or trailer no.
  auto?: boolean; // drafted by the system when stock hit its reorder point
  createdAt: string;
  expectedAt?: string;
  receivedAt?: string;
  handover?: Signoff; // who at the yard signed for the lorry, and who delivered it
  by: string;
};

/**
 * Someone signing to say they received goods (or are happy with finished work): who, their role, when, the condition,
 * and their signature. Images are storage keys, served only through /api/signoff to people allowed to see them.
 */
export type Signoff = {
  name: string; // who received it / signed
  role?: string; // e.g. "Site foreman, Cairn Campbell"
  from?: string; // who handed it over, when that isn't one of our users (the manufacturer's lorry driver)
  at: string;
  by: string; // user holding the phone
  allGood: boolean;
  note?: string; // what's wrong, or where it was left
  sig?: string; // signature image; missing only when nobody could sign (see unsigned)
  photo?: string;
  unsigned?: string; // why there's no signature, e.g. "Nobody on site — left at the side of the house"
};

export type ActionPlanRecord = {
  approvedAt: string;
  approvedBy: string;
  fingerprint: string; // what was approved: a change to the measurements afterwards needs approving again
  sent: { workerId: string; at: string }[]; // who it went to (WhatsApp + their own account)
  read: { workerId: string; at: string }[]; // who tapped "I've read it"
};

export type Notification = {
  id: string;
  at: string;
  orgId: string;
  roles?: Role[]; // empty/undefined = everyone at the org
  text: string;
  href: string;
  level: "info" | "action" | "warning";
  readBy: string[];
  userId?: string; // for one person only (e.g. "you've been put on CC-512")
};

export type Db = {
  version: 1;
  rev: number;
  seededAt: string;
  staffNamed?: boolean; // demo only: supplier teams named and in-flight orders given a picker/driver (done once)
  orgs: Org[];
  users: User[];
  products: Product[];
  movements: Movement[];
  orders: Order[];
  purchaseOrders: PurchaseOrder[];
  notifications: Notification[];
  // roofing company back office
  customers: Customer[];
  jobs: Job[];
  workers: Worker[];
  timesheets: Timesheet[];
  invoices: Invoice[];
  hires: Hire[];
  leftovers: Leftover[];
  messages: Message[];
  // privacy & legal (see lib/legal.ts)
  legalAcceptances: LegalAcceptance[];
  dataRequests: DataRequest[];
  // homeowners asking for a roofer (open demo: no logins yet — a private cookie keeps their profile)
  homeowners: Homeowner[];
  serviceRequests: ServiceRequest[];
  cisMonths: CisMonth[]; // roofer: per tax month, materials subcontractors supplied and whether the CIS300 return was filed and paid
  heldOrders: HeldOrder[]; // staff orders waiting for the owner's OK (the supplier doesn't see them yet)
  joinRequests: JoinRequest[]; // roofing companies asking to join (/start), for the system owner to check
  moneyChecks: MoneyCheck[]; // owner's verdicts on Money watch findings (audit trail)
  conversations: Conversation[]; // two-way messages: company ↔ company, roofer ↔ homeowner (see lib/biz/inbox.ts)
  loginCodes: LoginCode[]; // one-time sign-in codes sent by text (see lib/phone-login.ts); only a hash of each code is kept
  reminderTicks: ReminderTick[]; // "Waiting on you" items someone ticked off today — hidden for the whole company (see lib/reminders.ts)
  vehicles: Vehicle[]; // roofers' vans (lib/biz/fleet.ts) — brought over from the original roofer app
  vanServices: VanService[];
  fines: Fine[];
  expenses: Expense[]; // running costs: fuel, insurance, tax, repairs, fines… (feed Profit)
  fleetSeeded?: boolean; // demo only: Cairn Campbell's sample vans added (once)
  outsideSuppliers: OutsideSupplier[]; // suppliers a roofer uses who aren't on the network yet (lib/biz/outside.ts)
  outsideOrders: OutsideOrder[]; // orders sent to them as a private link by text / email
  outsideSeeded?: boolean; // demo only: Cairn's sample outside supplier and orders added (once)
  statements: Statement[]; // suppliers' monthly trade statements to roofing companies (lib/biz/statements.ts)
  statementsSeeded?: boolean; // demo only: last months' sample statements added (once)
  applicants: Applicant[]; // people looking for roofing work, on the network feed (lib/biz/recruit.ts)
  applicantsSeeded?: boolean; // demo only: sample applicants added (once)
  posts: Post[]; // the Network feed: suppliers' deals and news from companies and the network (lib/biz/posts.ts)
  postsSeeded?: boolean; // demo only: sample posts added (once)
  counters: { order: number; po: number; id: number; invoice?: number; statement?: number };
};

/** One person's agreement to the privacy notice / terms (and, for owners and managers, the SA + DPA for their company). */
export type LegalAcceptance = {
  id: string; userId: string; role: Role; orgId: string; company: string; name: string;
  version: string; consents: Record<string, boolean>; at: string; userAgent?: string;
};
/** "Ask to delete my data" requests, for the owner / system owner to act on. */
export type DataRequest = { id: string; userId: string; orgId: string; name: string; role: Role; kind: "delete"; note?: string; at: string; status: "open" | "done" };

// ---------------- Roofing company back office (one set per roofing company, keyed by rooferId) ----------------

export type Customer = {
  id: string; rooferId: string; name: string; phone: string; email: string; address: string; town: string;
  createdAt: string; builtBefore2000?: boolean; // older buildings need an asbestos check before work
  remindersOff?: boolean; // customer opted out of yearly reminders / storm alerts
  homeownerId?: string; // linked RoofLink homeowner (came through "Find a verified roofer")
};

export type JobType = "reslate" | "retile" | "repair" | "flat" | "gutters" | "chimney" | "leadwork" | "insurance" | "solar" | "other";
export type JobStatus = "quoted" | "booked" | "in_progress" | "complete" | "cancelled";

export type JobPhoto = { key: string; stage: "before" | "during" | "after" | "damage"; at: string; by: string; caption?: string };

export type Job = {
  id: string; rooferId: string; customerId: string; ref: string; title: string; type: JobType; status: JobStatus;
  address: string; town: string;
  quoteValue: number; // £ ex VAT agreed with the customer
  labourDaysQuoted: number;
  startDate?: string; // YYYY-MM-DD
  days: number; // planned working days
  crewIds: string[]; // worker ids
  createdAt: string; completedAt?: string;
  photos: JobPhoto[];
  rams?: { hazards?: string[]; method?: string; signed: { workerId: string; at: string }[] }; // hazards/method default to the job type's template
  scaffold?: { company: string; erectedAt: string; lastInspection?: string; tagPhoto?: string; struckAt?: string };
  skip?: { company: string; size: string; deliveredAt?: string; collectedAt?: string; wtnRef?: string; permitNeeded?: boolean; permitRef?: string };
  asbestos?: "not_needed" | "survey_booked" | "survey_clear" | "found";
  insurance?: { insurer: string; claimRef: string; damage: string };
  guarantee?: { issuedAt: string; years: number; manufacturerRegistered?: boolean };
  signoff?: Signoff; // the homeowner signing the finished job off on the crew's phone
  reportToken?: string; // unguessable id for the customer's public job report
  reviewRequestedAt?: string;
  weatherMoves?: { from: string; to: string; at: string; reason: string }[];
  legacyLabourCost?: number; // £ labour for jobs finished before timesheets were kept in the system
  log?: { at: string; by: string; text: string; ref?: string }[]; // job history: deliveries and other events, newest last
  materials?: { sku: string; qty: number }[]; // planned materials for the whole job (default: worked out from the job type and size)
  materialsBy?: { name: string; at: string }; // who last set the materials list by hand
  takeoff?: TakeoffInput & { at: string; by: string }; // the roof measurements the materials list was worked out from (lib/biz/takeoff.ts)
  scaffoldPlan?: ScaffoldInput & { at: string; by: string }; // the scaffold take-off (lib/biz/scaffold.ts)
  plan?: ActionPlanRecord; // the action plan: approved by the owner and sent to the crew (lib/biz/actionplan.ts)
  requestId?: string; // the homeowner's request this job came from (their material choices live there)
  // Emergency call-out from a homeowner: crew arrived → made safe (what was done, more work needed?) → homeowner confirms
  callout?: {
    arrivedAt?: string; arrivedBy?: string;
    madeSafeAt?: string; madeSafeBy?: string; note?: string; followUp?: boolean;
    homeownerOkAt?: string; homeownerIssue?: { at: string; text: string };
  };
  notes: string;
};

export type Worker = {
  id: string; rooferId: string; name: string; phone: string;
  kind: "employee" | "subcontractor"; trade: string; dayRate: number; // £ per 8-hour day
  cis?: { status: "gross" | "net20" | "net30"; utr: string; verification?: string; verifiedAt?: string }; // subcontractors only; verification = HMRC's verification number and the date HMRC gave it
  cards: { type: string; number: string; expires: string }[]; // CSCS, IPAF, PASMA, first aid…
  insuranceExpires?: string; // subcontractors' own public liability
  drives?: boolean; // allowed to drive company vans
  licence?: { expires?: string; points?: number; checkedAt?: string }; // photocard licence; points and the last DVLA check
  active: boolean;
  invite?: { token: string; createdAt: string }; // link for the employee to make their own account
};

export type Timesheet = {
  id: string; rooferId: string; workerId: string; jobId: string; date: string;
  clockIn: string; clockOut?: string; // ISO
  where?: { lat: number; lng: number; accuracy?: number }; // captured on clock-in when the phone allows it
  outWhere?: { lat: number; lng: number; accuracy?: number }; // captured on clock-out when the phone allows it
  self?: boolean; // clocked in by the worker on their own phone (not by the office)
  rate?: number; // £ day rate when the shift was worked (a later pay rise doesn't change past pay)
  // Forgot to clock out: the worker says when they finished; the owner / office approves it (hours = pay)
  ask?: { out: string; note?: string; at: string; by: string };
  // Every change made after the fact — the worker sees who changed their hours, when, and from what
  changes?: { at: string; by: string; what: string }[];
};

export type Invoice = {
  id: string; rooferId: string; jobId: string; customerId: string; number: string;
  kind: "deposit" | "stage" | "final";
  lines: { desc: string; amount: number }[]; // £ ex VAT
  vat: "standard" | "reverse_charge" | "none"; // reverse charge = construction services to a VAT-registered contractor
  issuedAt: string; dueAt: string; paidAt?: string; paidVia?: string;
  chases: { at: string; stage: "7" | "14" | "30"; channel: string }[];
};

/**
 * A supplier's monthly trade statement to one roofing company: every order that left the yard that month, priced when
 * the statement was made (so later price changes don't alter it), plus any credits or extra charges the supplier adds.
 */
export type Statement = {
  id: string; supplierId: string; rooferId: string; number: string;
  period: string; // YYYY-MM, the month the goods went out
  createdAt: string; status: "draft" | "sent";
  issuedAt?: string; dueAt?: string; // set when sent; due = issued + the supplier's terms
  orders: StatementOrder[];
  adjustments: { desc: string; amount: number }[]; // £ ex VAT; negative = credit (returns, goodwill)
  paidAt?: string; paidVia?: string; // the supplier confirms the money arrived
  rooferSaysPaid?: { at: string; by: string; method: string }; // the roofer's "we've paid", for the supplier to confirm
  chases: { at: string; stage: "7" | "14" | "30"; channel: string }[];
};
export type StatementOrder = {
  orderId: string; date: string; jobRef: string; siteAddress: string; // date = when it left the yard (YYYY-MM-DD)
  items: { sku: string; name: string; unit: string; qty: number; price: number; amount: number }[]; // price £ ex VAT
  net: number;
};

/**
 * Someone looking for roofing work, from the public "Start a roofing career" page (/careers). No login: their browser
 * holds a private key (also in the private link texted to them). Roofing companies see them on the network feed.
 */
export type Applicant = {
  id: string; key: string;
  name: string; phone: string; email: string; town: string;
  ageBand: "16-17" | "18-24" | "25+";
  role: "apprentice" | "labourer" | "roofer"; // what they're after
  experience: "none" | "under1" | "1to3" | "3plus";
  skills: string[]; tickets: string[]; // ids from SKILLS / TICKETS in lib/biz/recruit.ts
  hours: "full" | "part" | "either"; start: "now" | "2weeks" | "month";
  travel: number; // miles they'll travel to work
  about: string; // their pitch, in their own words
  showPhone: boolean; // companies may see their mobile (otherwise messages through the app only)
  status: "open" | "paused" | "hired";
  hiredBy?: string; hiredAt?: string; // hiredBy: a company on the network, or "elsewhere"
  createdAt: string; updatedAt: string; expiresAt: string; // on the feed for 90 days, then hidden until they renew
  consentVersion: string; ipHash?: string;
  picks: Record<string, { stage: "shortlist" | "contacted" | "interview" | "hired" | "not_now"; at: string; by: string; note?: string }>; // each company's own list, private to it
  seenBy?: string[]; // companies that opened the full profile (the applicant sees how many)
  cv?: ApplicantCv; // their CV (required for new applications since 19 Dec 2026; earlier ones may not have one)
};

/** An applicant's CV, kept in private storage (lib/cv-files.ts) and served only through /api/careers/cv/[id]. */
export type ApplicantCv = {
  key: string; // storage key, e.g. "cv-k3j9x2-mj4abc.pdf"; "sample" for the demo's made-up people (drawn on request)
  name: string; // file name to show and download with, e.g. "Ryan Murray CV.pdf"
  kind: "pdf" | "docx" | "jpg" | "png";
  size: number; // bytes
  at: string; // when it was uploaded
  sample?: true;
};

export type Hire = {
  id: string; rooferId: string; item: string; company: string; jobId?: string;
  onHire: string; offHire?: string; dailyRate: number;
};

export type Leftover = {
  id: string; rooferId: string; jobId: string; supplierId: string; sku: string; qty: number;
  action: "return" | "next_job" | "store"; toJobId?: string; status: "logged" | "requested" | "done"; at: string;
};

/** Every automated text / email / WhatsApp. "queued" until it's sent for real (lib/deliver.ts: real companies with Twilio / Resend keys). */
export type Message = {
  id: string; orgId: string; at: string; channel: "sms" | "email" | "whatsapp";
  to: string; toName: string; subject?: string; body: string; reason: string; // e.g. "payment chase 7 days"
  status: "queued" | "sending" | "sent" | "failed"; ref?: string; // job / invoice id
  claimedAt?: string; sentAt?: string; error?: string; // set by the sender (lib/deliver.ts)
  via?: "sms"; // a WhatsApp message that went as a text (WhatsApp isn't connected yet)
};


/** A homeowner using "Find a verified roofer". No login yet: their browser holds a private random key to this record. */
export type Homeowner = {
  id: string; key: string; name: string; phone: string; email: string; address: string; town: string;
  createdAt: string; marketing?: boolean; consentVersion?: string;
};

/** A roofer's quote on a homeowner's quote request (the homeowner compares them and chooses one). */
export type Quote = {
  price: number; // £ the homeowner pays
  vatIncluded: boolean;
  includes: string; // what the price covers
  startBy: string; // earliest start, YYYY-MM-DD
  days: number; // working days on site
  guaranteeYears: number;
  validUntil: string; // YYYY-MM-DD
  note?: string;
  at: string; by: string; updatedAt?: string;
};
export type RequestOffer = {
  rooferId: string; status: "sent" | "accepted" | "declined" | "withdrawn";
  respondedAt?: string; reason?: string;
  visitAt?: string; // survey date/time (quote) or arrival estimate (emergency)
  jobId?: string;
  quote?: Quote;
  outcome?: "chosen" | "not_chosen"; outcomeAt?: string; // the homeowner's choice between quotes
};
/** A homeowner's request, sent to up to 3 verified roofers (or 1 for an emergency). */
export type ServiceRequest = {
  id: string; token: string; homeownerId: string; kind: "emergency" | "quote"; jobType: JobType;
  ipHash?: string; // hashed sender address, for spam limits only
  town: string; address: string; description: string; createdAt: string;
  status: "open" | "accepted" | "cancelled" | "expired";
  offers: RequestOffer[];
  timeline: { at: string; text: string }[];
  materialChoices?: { group: string; sku: string }[]; // the homeowner's picks ("let my roofer decide" = no entry)
  choicesAt?: string;
  materialsOrderedAt?: string; // the roofer approved and ordered them — no more changes in the app after this
  photos?: { key: string; at: string }[]; // homeowner's photos of the problem (private storage; only they and the roofers still in the running can see them)
  chosenAt?: string; // when the homeowner chose one of the quotes
  source?: "page"; // came from the roofer's own quote page (sent only to them), not Find a verified roofer
  estimate?: PageEstimate; // the instant price the quote page showed the customer
  house?: HouseSpec; // the home they built in 3D ("See your new roof go on"): its shape, for the roofer before the visit
};

/** A materials order placed by staff that's big or looks like a repeat: it waits for the owner before reaching the supplier. */
export type HeldOrder = {
  id: string; rooferId: string; supplierId: string; by: string; at: string;
  value: number; reasons: string[]; how?: string;
  order: { rooferId: string; jobId?: string; channel: Order["channel"]; jobRef: string; siteAddress: string; fulfilment: Order["fulfilment"]; neededBy: string; window: Order["window"]; notes: string; lines: { sku: string; qty: number }[] };
  status: "waiting" | "approved" | "rejected"; decidedAt?: string; decidedBy?: string; orderId?: string; reason?: string;
};
/** The owner checked a Money watch finding: fine, or needs looking into. */
export type MoneyCheck = { key: string; orgId: string; verdict: "ok" | "investigate"; by: string; at: string; note?: string };

/** One side of a conversation: a company (its office staff share one inbox) or a homeowner. */
export type Party = { kind: "org"; id: string } | { kind: "home"; id: string } | { kind: "applicant"; id: string };
export type ChatMessage = { id: string; at: string; from: Party; by: string; name: string; text: string }; // by: user id, or the homeowner's id
/** Two parties writing to each other. `seen` holds, per party ("org:healeys", "home:h_1"), when they last read it. */
export type Conversation = { id: string; a: Party; b: Party; messages: ChatMessage[]; seen: Record<string, string>; updatedAt: string };

/** A one-time sign-in code texted to a mobile. Only a hash of the code is stored; it expires and allows a few tries. */
/** One "Waiting on you" item ticked ✓ by someone: gone from everyone's list at that company for the rest of the (UK) day. */
export type ReminderTick = { orgId: string; key: string; day: string; by: string; at: string };
export type LoginCode = { id: string; phone: string; userId: string; hash: string; createdAt: string; expiresAt: string; attempts: number; ip?: string };

// ---- Vans, servicing, fines and running costs (brought over from the original roofer app). Dates are "YYYY-MM-DD". ----
export type VehicleStatus = "in_use" | "at_yard" | "in_garage" | "off_road";
export type Vehicle = {
  id: string; rooferId: string; reg: string; make: string; model: string; year?: number;
  kind: "Van" | "Pickup" | "Tipper" | "Flatbed" | "Car"; fuel: "Diesel" | "Petrol" | "Electric" | "Hybrid";
  status: VehicleStatus; mileage: number; mileageAt?: string;
  nextServiceMiles?: number; nextServiceDate?: string;
  docs: { mot: string; tax: string; insurance: string; breakdown?: string }; // expiry / renewal dates
  driverId?: string; // usual driver (worker id)
  notes?: string; createdAt: string;
};
export type ServiceType = "service" | "mot" | "repair" | "tyres" | "bodywork" | "equipment";
export type VanService = {
  id: string; rooferId: string; vehicleId: string; type: ServiceType; description: string; garage: string;
  date: string; status: "booked" | "in" | "done"; cost: number; mileage?: number; doneAt?: string; expenseId?: string;
};
export type FineStatus = "to_name" | "named" | "paid" | "appealed" | "recharged";
export type Fine = {
  id: string; rooferId: string; vehicleId: string; workerId?: string; // who was driving
  date: string; ref: string; type: "parking" | "speeding" | "bus_lane" | "congestion" | "other";
  description: string; location: string; points: number; amount: number;
  nameBy: string; discountBy?: string; // 28 days to name the driver; usually 14 days at the reduced rate
  status: FineStatus; expenseId?: string; pointsAdded?: boolean;
};
export type ExpenseCategory = "fuel" | "repairs" | "insurance" | "road_tax" | "mot" | "tyres" | "parking" | "equipment" | "fines" | "phones" | "premises" | "other";
export type Expense = {
  id: string; rooferId: string; date: string; category: ExpenseCategory; amount: number; // £ inc VAT, as paid
  description: string; vehicleId?: string; method?: "card" | "fuel_card" | "bank" | "cash";
  by: string; at: string; auto?: "service" | "fine"; // written by the van service / fine screens
};

// ---- Ordering from suppliers who aren't on the network yet (brought over from the original roofer app) ----
/** A merchant a roofer buys from that isn't on the network: orders go to them as a private link by text / email. */
export type OutsideSupplier = {
  id: string; rooferId: string; name: string; contact?: string; email?: string; phone?: string;
  account?: string; // the roofer's account number with them
  active: boolean; createdAt: string;
};
export type OutsideOrder = {
  id: string; ref: string; rooferId: string; supplierId: string;
  token: string; // the supplier's private link: /supply/<token>
  jobId?: string; siteName: string; address: string;
  items: { description: string; qty: number; unit: string }[];
  deliverBy: string; window: "am" | "pm" | "any";
  contactName?: string; contactPhone?: string; notes?: string;
  status: "sent" | "confirmed" | "declined" | "delivered" | "cancelled";
  reply?: { at: string; action: "confirm" | "decline"; date?: string; note?: string };
  sends: string[]; // when the link was sent (first send + resends)
  log: { at: string; text: string }[];
  createdAt: string; by: string; // who sent it (name)
};

/** A supplier's deal on the Network feed. Orders placed while it runs get the discount as a credit on the monthly statement. */
export type PostDeal = {
  skus: string[]; // the supplier's own products it covers
  off: { kind: "percent"; value: number } | { kind: "price"; value: number } | { kind: "none" }; // price: £ per unit ex VAT (one product only); none: e.g. free delivery
  endsOn: string; // YYYY-MM-DD (UK): the last day orders get it
  endedAt?: string; // the supplier ended it early
};

/** A post on the Network feed: a supplier's deal, or news from a company or from the network itself. */
export type Post = {
  id: string;
  orgId: string; // who posted it (a supplier, a roofing company, or the platform)
  by: string; // user id
  byName: string;
  kind: "deal" | "news";
  title: string;
  body: string;
  link?: string; // https only
  createdAt: string;
  deal?: PostDeal;
  useful: string[]; // companies that found it useful (one tap per company)
  reports?: { orgId: string; at: string; why: string }[];
  removed?: { at: string; by: string; why?: string }; // taken down by the poster or the network
  sample?: boolean; // demo only: made-up example content, shown with a "Sample" label
};

/** One roofing company's CIS tax month (YYYY-MM = the month ending on the 5th). */
export type CisMonth = {
  orgId: string; month: string;
  materials: { workerId: string; amount: number }[]; // materials the subcontractor bought for the work (no CIS taken off these)
  filedAt?: string; filedBy?: string; // CIS300 return sent to HMRC (outside the app)
  paidAt?: string; paidBy?: string; // deductions paid to HMRC
  sent: { workerId: string; at: string }[]; // payment and deduction statements sent to subcontractors
};
