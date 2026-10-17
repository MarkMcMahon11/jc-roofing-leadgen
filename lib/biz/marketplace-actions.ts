"use server";
// Homeowner side ("Find a verified roofer") + the roofer's answer. Open demo: no logins — the homeowner's browser keeps
// a private random key (httpOnly cookie) that links them to their profile and requests.
import { cookies, headers } from "next/headers";
import { createHash, randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { act, fail, no, nextId, notify, type Result } from "../act";
import { mutateDb, getDb } from "../store";
import { TOWN_NAMES } from "../geo";
import { ymd } from "../format";
import { LEGAL_VERSION } from "../legal";
import { canManage } from "./common";
import { deletePhoto, savePhoto, stripJpegMeta } from "../photos";
import { checkQuote, exVat, quoteLive, shortDay, type QuoteInput } from "./quotes";
import { awaitingAnswer, isLive, JOB_TYPES, jobTypeLabel, matchRoofers, MAX_REQUEST_PHOTOS, type RooferMatch } from "./marketplace";
import type { Customer, Db, Job, JobType, Org, RequestOffer, ServiceRequest, User } from "../types";

const COOKIE = "rl_home";
const key = () => randomBytes(24).toString("base64url");
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const ukPhone = (p: string) => /^[+()\d\s-]{9,20}$/.test(p) && p.replace(/\D/g, "").length >= 10;

async function myKey() { return (await cookies()).get(COOKIE)?.value ?? ""; }

/** Public: the verified roofers for a town, best first. */
export async function findRoofers(town: string, kind: "emergency" | "quote"): Promise<RooferMatch[]> {
  if (!TOWN_NAMES.includes(town) || (kind !== "emergency" && kind !== "quote")) return [];
  return matchRoofers(await getDb(), town, kind, Date.now());
}

type NewRequest = {
  kind: "emergency" | "quote"; jobType: string; town: string; address: string; description: string;
  name: string; phone: string; email: string; privacy: boolean; contact: boolean; marketing: boolean; rooferIds: string[];
};

/** Public: send a request to the chosen verified roofers. Returns the private tracking token. */
export async function submitRequest(v: NewRequest): Promise<Result> {
  if (!v || typeof v !== "object") return fail("Invalid request.");
  const kind = v.kind === "emergency" ? "emergency" : v.kind === "quote" ? "quote" : null;
  const jobType = JOB_TYPES.find((t) => t.type === v.jobType)?.type as JobType | undefined;
  const town = TOWN_NAMES.includes(v.town) ? v.town : "";
  const name = str(v.name, 80), phone = str(v.phone, 20), email = str(v.email, 120), address = str(v.address, 160), description = str(v.description, 1200);
  if (!kind || !jobType) return fail("Choose the type of job.");
  if (!town) return fail("Choose your town.");
  if (!address) return fail("Enter the address of the property.");
  if (name.length < 2) return fail("Enter your name.");
  if (!ukPhone(phone)) return fail("Enter a phone number the roofer can call.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("That email address doesn't look right.");
  if (!v.privacy || !v.contact) return fail("Please tick the two required boxes so roofers can contact you.");
  const ids = Array.isArray(v.rooferIds) ? [...new Set(v.rooferIds.filter((x) => typeof x === "string"))] : [];
  if (!ids.length) return fail("Choose at least one roofer.");
  if (ids.length > 3) return fail("Choose up to 3 roofers.");

  const hdr = await headers();
  const ip = (hdr.get("x-forwarded-for") ?? "").split(",")[0].trim() || hdr.get("x-real-ip") || "unknown";
  const ipHash = createHash("sha256").update(`rooflink|${ip}`).digest("hex").slice(0, 24);
  const digits = phone.replace(/\D/g, "").slice(-10);
  const jar = await cookies();
  let k = jar.get(COOKIE)?.value ?? "";
  if (!k) k = key();
  const now = new Date().toISOString();
  const res = await mutateDb((db) => {
    const allowed = new Set(matchRoofers(db, town, kind, Date.now(), 8).map((m) => m.rooferId));
    if (ids.some((id) => !allowed.has(id))) return { error: "One of those roofers can't take this job any more — search again." };
    const day = db.serviceRequests.filter((r) => Date.now() - Date.parse(r.createdAt) < 86_400_000);
    let h = db.homeowners.find((x) => x.key === k);
    const samePhone = new Set(db.homeowners.filter((x) => x.phone.replace(/\D/g, "").slice(-10) === digits).map((x) => x.id));
    // Spam limits that survive clearing cookies: per device, per phone number and per connection, plus per roofer per hour
    if (day.filter((r) => (h && r.homeownerId === h.id) || samePhone.has(r.homeownerId) || r.ipHash === ipHash).length >= 5) return { error: "You've sent 5 requests today — please wait for the roofers to reply." };
    const hour = day.filter((r) => Date.now() - Date.parse(r.createdAt) < 3_600_000);
    if (ids.some((id) => hour.filter((r) => r.offers.some((o) => o.rooferId === id)).length >= 15)) return { error: "That roofer is getting a lot of requests right now — please try again shortly or choose another." };
    if (db.serviceRequests.filter((r) => isLive(r, Date.now())).length > 2000) return { error: "We're very busy right now — please try again later." };
    if (!h) { h = { id: nextId(db, "h"), key: k, name, phone, email, address, town, createdAt: now }; db.homeowners.push(h); }
    Object.assign(h, { name, phone, email, address, town, marketing: !!v.marketing, consentVersion: LEGAL_VERSION });
    const r: ServiceRequest = {
      id: nextId(db, "sr"), token: randomBytes(18).toString("base64url"), homeownerId: h.id, kind, jobType, town, address, description, ipHash,
      createdAt: now, status: "open", offers: ids.map((rooferId) => ({ rooferId, status: "sent" as const })),
      timeline: [{ at: now, text: `${kind === "emergency" ? "Emergency request" : "Quote request"} sent to ${ids.length} verified roofer${ids.length === 1 ? "" : "s"}` }],
    };
    db.serviceRequests.push(r);
    for (const id of ids) notify(db, id, `${kind === "emergency" ? "🚨 Emergency" : "New enquiry"}: ${jobTypeLabel(jobType)} in ${town} — ${description.slice(0, 80) || "no details given"}. Accept it on Enquiries.`, "/r/enquiries", kind === "emergency" ? "warning" : "action", ["owner", "office"]);
    return { token: r.token };
  });
  if ("error" in res) return fail(res.error as string);
  jar.set(COOKIE, k, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86400 });
  revalidatePath("/r/enquiries");
  return { ok: true, id: res.token };
}

/** Homeowner: cancel their own request. */
export async function cancelRequest(token: string): Promise<Result> {
  if (typeof token !== "string") return fail("Invalid request.");
  const k = await myKey();
  const r = await mutateDb((db) => {
    const h = db.homeowners.find((x) => x.key === k);
    const req = db.serviceRequests.find((x) => x.token === token);
    if (!req || !h || req.homeownerId !== h.id) return "Only the person who sent this request can cancel it.";
    if (req.status === "cancelled") return "Already cancelled.";
    // Quote requests can be cancelled while quotes are coming in; once a roofer is chosen (or for a booked emergency) call them
    if (req.status !== "open" && !(req.kind === "quote" && req.status === "accepted" && !req.chosenAt)) return "A roofer has already been booked — call them to cancel.";
    const now = new Date().toISOString();
    req.status = "cancelled";
    req.timeline.push({ at: now, text: "Cancelled by you" });
    for (const o of req.offers) {
      if (o.status === "sent" || o.status === "accepted") notify(db, o.rooferId, `Enquiry cancelled by the homeowner: ${jobTypeLabel(req.jobType)} in ${req.town}`, "/r/enquiries", "info", ["owner", "office"]);
      if (o.status === "sent") o.status = "withdrawn";
      if (o.status === "accepted") releaseRoofer(db, o, now, "The homeowner cancelled their request — job closed, nothing more to do");
    }
    return "";
  });
  return r ? fail(r) : { ok: true };
}

/**
 * A roofer is out of the running (homeowner chose someone else, or cancelled): close their draft job and remove the
 * homeowner's contact details from their records, unless that customer has other live work with them.
 */
function releaseRoofer(db: Db, offer: RequestOffer, now: string, why: string) {
  const j = db.jobs.find((x) => x.id === offer.jobId);
  if (!j || (j.status !== "quoted" && j.status !== "booked")) return;
  Object.assign(j, { status: "cancelled", crewIds: [], notes: why });
  j.log = [...(j.log ?? []), { at: now, by: "homeowner", text: why }];
  const c = db.customers.find((x) => x.id === j.customerId);
  if (c && !db.jobs.some((x) => x.customerId === c.id && x.id !== j.id && x.status !== "cancelled"))
    Object.assign(c, { name: "Homeowner (chose another roofer)", phone: "", email: "", address: "", homeownerId: undefined, remindersOff: true });
}

/** Homeowner: update their details. */
export async function updateMyProfile(v: { name: string; phone: string; email: string; address: string; town: string; marketing: boolean }): Promise<Result> {
  const k = await myKey();
  const name = str(v?.name, 80), phone = str(v?.phone, 20), email = str(v?.email, 120), address = str(v?.address, 160);
  if (name.length < 2) return fail("Enter your name.");
  if (!ukPhone(phone)) return fail("Enter a valid phone number.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("That email address doesn't look right.");
  if (!TOWN_NAMES.includes(v?.town)) return fail("Choose your town.");
  const ok = await mutateDb((db) => {
    const h = db.homeowners.find((x) => x.key === k);
    if (!h) return false;
    Object.assign(h, { name, phone, email, address, town: v.town, marketing: !!v.marketing });
    return true;
  });
  return ok ? { ok: true } : fail("We couldn't find your profile on this device.");
}

/** Homeowner: delete their profile and personal details (requests stay as anonymous history for the roofers). */
export async function deleteMyData(): Promise<Result> {
  const k = await myKey();
  const ok = await mutateDb((db) => {
    const h = db.homeowners.find((x) => x.key === k);
    if (!h) return false;
    for (const r of db.serviceRequests.filter((x) => x.homeownerId === h.id)) {
      r.address = "(removed at the homeowner's request)"; r.description = ""; r.homeownerId = "deleted";
      if (r.status === "open") r.status = "cancelled";
      for (const o of r.offers) if (o.status === "sent") o.status = "withdrawn";
    }
    db.homeowners = db.homeowners.filter((x) => x.id !== h.id);
    return true;
  });
  (await cookies()).delete(COOKIE);
  return ok ? { ok: true } : fail("Nothing to delete on this device.");
}

/** Accepting an enquiry: the homeowner becomes this roofer's customer, with a quoted job in their Jobs list. */
function openJob(db: Db, req: ServiceRequest, offer: RequestOffer, org: Org, user: User, now: string, logText: string): Job {
  const h = db.homeowners.find((x) => x.id === req.homeownerId) ?? no("The homeowner has removed their details.");
  const c: Customer = { id: nextId(db, "c"), rooferId: org.id, name: h.name, phone: h.phone, email: h.email, address: req.address, town: req.town, createdAt: now, homeownerId: h.id };
  db.customers.push(c);
  const n = Math.max(300, ...db.jobs.filter((j) => j.rooferId === org.id).map((j) => Number(j.ref.match(/-(\d+)$/)?.[1] ?? 0))) + 1;
  const job: Job = {
    id: nextId(db, "j"), rooferId: org.id, customerId: c.id, ref: `${org.id.slice(0, 3).toUpperCase()}-${n}`, title: jobTypeLabel(req.jobType), type: req.jobType,
    requestId: req.id, status: "quoted", address: req.address, town: req.town, quoteValue: 0, labourDaysQuoted: 1, days: 1, crewIds: [], createdAt: now, photos: [],
    notes: `${req.kind === "emergency" ? "EMERGENCY — " : ""}From Find a verified roofer: ${req.description}`.slice(0, 2000),
    log: [{ at: now, by: user.id, text: logText }],
  };
  db.jobs.push(job);
  offer.jobId = job.id;
  return job;
}

/**
 * Roofer (owner/office): accept an enquiry. Creates the customer and a quoted job in their Jobs list and tells the homeowner.
 * Emergencies go to whoever accepts first; quote requests can be accepted by up to 3 roofers (the homeowner compares).
 */
export async function acceptRequest(requestId: string, visitAt: string, crewIds: string[] = []): Promise<Result> {
  if (!Array.isArray(crewIds) || crewIds.length > 8 || crewIds.some((x) => typeof x !== "string")) return fail("Invalid crew.");
  if (typeof requestId !== "string" || typeof visitAt !== "string" || Number.isNaN(Date.parse(visitAt))) return fail("Pick a date and time.");
  const t = Date.parse(visitAt);
  if (t < Date.now() - 3_600_000 || t > Date.now() + 60 * 86_400_000) return fail("Pick a time in the next two months.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can accept enquiries.");
    const req = db.serviceRequests.find((r) => r.id === requestId) ?? no("Enquiry not found.");
    const offer = req.offers.find((o) => o.rooferId === org.id) ?? no("This enquiry wasn't sent to you.");
    if (req.status === "cancelled") no("The homeowner cancelled this enquiry.");
    if (req.chosenAt) no("The homeowner has already chosen a roofer.");
    if (offer.status === "sent" && !awaitingAnswer(req, Date.parse(now))) no(req.kind === "emergency" ? "This emergency is over 2 hours old and has lapsed." : "This request is over a week old and has lapsed.");
    if (offer.status !== "sent") no(offer.status === "withdrawn" ? "Another roofer already took this emergency." : "You've already answered this enquiry.");
    const job = openJob(db, req, offer, org, user, now, `Enquiry accepted by ${user.name} — ${req.kind === "emergency" ? "crew arriving" : "survey"} ${new Date(t).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}`);
    if (req.kind === "emergency") { job.status = "booked"; job.startDate = ymd(t); } // crew can open it and mark arrived / made safe
    const crew = [...new Set(crewIds)].filter((id) => db.workers.some((w) => w.id === id && w.rooferId === org.id && w.active));
    if (crew.length) {
      job.crewIds = crew;
      for (const w of crew) {
        const u = db.users.find((x) => x.workerId === w && x.orgId === org.id);
        if (u) notify(db, org.id, `${req.kind === "emergency" ? "🚨 Emergency" : "Survey"} for you: ${jobTypeLabel(req.jobType).toLowerCase()} in ${req.town}, ${new Date(t).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })} — tap “We've arrived” when you get there`, `/r/jobs/${job.id}`, "action", undefined, u.id);
      }
      job.log = [...(job.log ?? []), { at: now, by: user.id, text: `Crew: ${crew.map((id) => db.workers.find((w) => w.id === id)?.name).join(", ")}` }];
    }
    Object.assign(offer, { status: "accepted", respondedAt: now, visitAt: new Date(t).toISOString(), jobId: job.id });
    req.status = "accepted";
    const when = new Date(t).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
    req.timeline.push({ at: now, text: req.kind === "emergency" ? `${org.short} is on it — crew expected ${when}` : `${org.short} accepted — survey booked for ${when}` });
    if (req.kind === "emergency") for (const o of req.offers) if (o.status === "sent") { o.status = "withdrawn"; notify(db, o.rooferId, `Emergency in ${req.town} was taken by another roofer`, "/r/enquiries", "info", ["owner", "office"]); }
    return job.id;
  });
}

/** Roofer (owner/office): decline an enquiry with a short reason the homeowner sees. */
export async function declineRequest(requestId: string, reason: string): Promise<Result> {
  if (typeof requestId !== "string") return fail("Invalid request.");
  const why = str(reason, 200) || "Fully booked";
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can answer enquiries.");
    const req = db.serviceRequests.find((r) => r.id === requestId) ?? no("Enquiry not found.");
    const offer = req.offers.find((o) => o.rooferId === org.id) ?? no("This enquiry wasn't sent to you.");
    if (offer.status !== "sent") no("You've already answered this enquiry.");
    Object.assign(offer, { status: "declined", respondedAt: now, reason: why });
    req.timeline.push({ at: now, text: `${org.short} can't take it (${why})` });
    if (req.status === "open" && req.offers.every((o) => o.status === "declined" || o.status === "withdrawn")) {
      req.status = "expired";
      req.timeline.push({ at: now, text: "None of the chosen roofers could take it — search again to send it to others" });
    }
  });
}

/** Homeowner: save their material picks for a request. If a roofer has already accepted, they're told. */
export async function saveMaterialChoices(token: string, choices: { group: string; sku: string }[]): Promise<Result> {
  if (typeof token !== "string" || !Array.isArray(choices) || choices.length > 10) return fail("Invalid request.");
  const { CHOICE_GROUPS } = await import("./homechoices");
  const k = await myKey();
  const r = await mutateDb((db) => {
    const h = db.homeowners.find((x) => x.key === k);
    const req = db.serviceRequests.find((x) => x.token === token);
    if (!req || !h || req.homeownerId !== h.id) return "Only the person who sent this request can choose its materials.";
    if (req.status === "cancelled") return "This request was cancelled.";
    if (req.materialsOrderedAt) return "Your roofer has already ordered your materials — call them if you want to change anything.";
    const clean: { group: string; sku: string }[] = [];
    for (const c of choices) {
      const g = CHOICE_GROUPS.find((x) => x.id === c?.group);
      if (!g || typeof c.sku !== "string") return "Unknown choice.";
      const p = db.products.find((x) => x.sku === c.sku && x.active);
      if (!p || !g.categories.includes(p.category) || (g.skus && !g.skus.includes(p.sku))) return "That product isn't available for this.";
      if (!clean.some((x) => x.group === g.id)) clean.push({ group: g.id, sku: c.sku });
    }
    const now = new Date().toISOString();
    req.materialChoices = clean;
    req.choicesAt = now;
    req.timeline.push({ at: now, text: clean.length ? `You chose your materials (${clean.length})` : "You left the materials to your roofer" });
    for (const o of req.offers.filter((x) => x.status === "accepted")) {
      notify(db, o.rooferId, `The homeowner in ${req.town} chose their materials for ${jobTypeLabel(req.jobType)} — check and approve the order on the job.`, o.jobId ? `/r/jobs/${o.jobId}#choices` : "/r/enquiries", "action", ["owner", "office"]);
    }
    return "";
  });
  return r ? fail(r) : { ok: true };
}


/**
 * Homeowner: add one photo of the problem to their request (the phone sends them one after another, already shrunk to a
 * ~1280 px JPEG, which also strips location data). Only from the device that sent the request, while it's open or booked.
 */
export async function addRequestPhoto(token: string, photoBase64: string): Promise<Result> {
  if (typeof token !== "string" || typeof photoBase64 !== "string") return fail("Invalid request.");
  if (photoBase64.length > 3_500_000) return fail("That photo is too big. Try another.");
  const raw = Buffer.from(photoBase64, "base64");
  if (raw.length < 1000 || raw.length > 2_500_000 || raw[0] !== 0xff || raw[1] !== 0xd8 || raw[2] !== 0xff) return fail("That photo didn't come through. Try again.");
  const bytes = stripJpegMeta(raw); // location data is removed on the server too, not only on the phone
  const k = await myKey();
  const check = (db: Awaited<ReturnType<typeof getDb>>) => {
    const h = db.homeowners.find((x) => x.key === k);
    const req = db.serviceRequests.find((x) => x.token === token);
    if (!k || !req || !h || req.homeownerId !== h.id) return { error: "Only the person who sent this request can add photos." } as const;
    if (req.status !== "open" && req.status !== "accepted") return { error: "This request is closed." } as const;
    if (req.status === "open" && !isLive(req, Date.now())) return { error: "This request has expired — search again." } as const;
    if ((req.photos?.length ?? 0) >= MAX_REQUEST_PHOTOS) return { error: `You can add up to ${MAX_REQUEST_PHOTOS} photos.` } as const;
    // Storage guard: at most 20 photos an hour from one homeowner across all their requests
    const hourAgo = Date.now() - 3_600_000;
    if (db.serviceRequests.filter((x) => x.homeownerId === h.id).flatMap((x) => x.photos ?? []).filter((p) => Date.parse(p.at) > hourAgo).length >= 20) return { error: "That's a lot of photos — please try again in an hour." } as const;
    return { req } as const;
  };
  const first = check(await getDb());
  if ("error" in first) return fail(first.error!);
  const file = `req-${first.req.id.replace(/[^A-Za-z0-9]/g, "")}-${Date.now()}-${randomBytes(4).toString("hex")}.jpg`;
  try { await savePhoto(file, bytes); } catch (e) { console.error("[request-photo]", e); return fail("Couldn't save the photo. Check your signal and try again."); }
  const err = await mutateDb((db) => {
    const c = check(db);
    if ("error" in c) return c.error!;
    const now = new Date().toISOString();
    c.req.photos = [...(c.req.photos ?? []), { key: file, at: now }];
    // Photos sent with the request arrive with it; ones added later get a nudge to the roofers
    if (Date.now() - Date.parse(c.req.createdAt) > 5 * 60_000) {
      const last = c.req.timeline.at(-1);
      if (!last?.text.startsWith("You added photos") || Date.now() - Date.parse(last.at) > 10 * 60_000) {
        c.req.timeline.push({ at: now, text: "You added photos of the problem" });
        for (const o of c.req.offers.filter((x) => x.status === "sent" || x.status === "accepted"))
          notify(db, o.rooferId, `The homeowner in ${c.req.town} added photos to their ${jobTypeLabel(c.req.jobType).toLowerCase()} request`, o.jobId ? `/r/jobs/${o.jobId}` : "/r/enquiries", "info", ["owner", "office"]);
      }
    }
    return "";
  });
  if (err) { await deletePhoto(file); return fail(err); } // don't leave a stray file behind
  return { ok: true };
}

const gbpWhole = (n: number) => `£${n.toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;

/**
 * Roofer (owner/office): send (or update) a quote on a homeowner's quote request — straight from the enquiry (photos and
 * description) or after a survey. Sending from the enquiry also accepts it (customer + quoted job in Jobs). The homeowner
 * compares all quotes and chooses; until then the roofer can update theirs.
 */
export async function sendQuote(requestId: string, input: QuoteInput): Promise<Result> {
  if (typeof requestId !== "string") return fail("Invalid request.");
  const c = checkQuote(input, Date.now());
  if ("error" in c) return fail(c.error);
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can send quotes.");
    const req = db.serviceRequests.find((r) => r.id === requestId) ?? no("Enquiry not found.");
    if (req.kind !== "quote") no("Emergencies don't take quotes — accept it and send a crew.");
    const offer = req.offers.find((o) => o.rooferId === org.id) ?? no("This enquiry wasn't sent to you.");
    if (req.status === "cancelled") no("The homeowner cancelled this request.");
    if (req.chosenAt) no(offer.outcome === "chosen" ? "The homeowner already chose your quote." : "The homeowner has already chosen another roofer.");
    if (offer.status === "sent") {
      if (!awaitingAnswer(req, Date.parse(now))) no("This request is over a week old and has lapsed.");
      openJob(db, req, offer, org, user, now, `Quote sent from the enquiry by ${user.name}`);
      Object.assign(offer, { status: "accepted", respondedAt: now });
      req.status = "accepted";
    } else if (offer.status !== "accepted") no("You've already declined this enquiry.");
    const update = !!offer.quote;
    offer.quote = { ...c.quote, at: offer.quote?.at ?? now, by: user.id, ...(update ? { updatedAt: now } : {}) };
    const job = db.jobs.find((j) => j.id === offer.jobId);
    if (job) {
      Object.assign(job, { quoteValue: exVat(c.quote), labourDaysQuoted: c.quote.days, days: c.quote.days });
      job.log = [...(job.log ?? []), { at: now, by: user.id, text: `${update ? "Quote updated" : "Quote sent"}: ${gbpWhole(c.quote.price)}${c.quote.vatIncluded ? " inc VAT" : ""}, start from ${shortDay(c.quote.startBy)}, ${c.quote.days} day${c.quote.days === 1 ? "" : "s"}, ${c.quote.guaranteeYears}-year guarantee` }];
    }
    req.timeline.push({ at: now, text: `${org.short} ${update ? "updated their quote" : "sent a quote"}: ${gbpWhole(c.quote.price)}` });
  });
}

/**
 * Homeowner: choose one of the quotes. The chosen roofer is told to book the start; every other roofer is told they
 * weren't chosen (their draft job closes and any survey is called off) so they can get on with their day.
 */
export async function chooseQuote(token: string, rooferId: string, seen: string): Promise<Result> {
  if (typeof token !== "string" || typeof rooferId !== "string" || typeof seen !== "string") return fail("Invalid request.");
  const k = await myKey();
  const err = await mutateDb((db) => {
    const h = db.homeowners.find((x) => x.key === k);
    const req = db.serviceRequests.find((x) => x.token === token);
    if (!k || !req || !h || req.homeownerId !== h.id) return "Only the person who sent this request can choose a quote.";
    if (req.kind !== "quote") return "This isn't a quote request.";
    if (req.status === "cancelled") return "This request was cancelled.";
    if (req.chosenAt) return "You've already chosen a roofer for this job.";
    const pick = req.offers.find((o) => o.rooferId === rooferId && o.status === "accepted" && o.quote);
    if (!pick?.quote) return "That quote isn't available.";
    if (!quoteLive(pick.quote, Date.now())) return "That quote has expired — ask the roofer to send a fresh one.";
    if ((pick.quote.updatedAt ?? pick.quote.at) !== seen) return "This roofer has just updated their quote — check the new price, then choose again.";
    const now = new Date().toISOString();
    const name = (id: string) => db.orgs.find((o) => o.id === id)?.short ?? "the roofer";
    req.chosenAt = now;
    Object.assign(pick, { outcome: "chosen", outcomeAt: now });
    const job = db.jobs.find((j) => j.id === pick.jobId);
    if (job && job.status === "quoted") {
      job.startDate = pick.quote.startBy;
      job.log = [...(job.log ?? []), { at: now, by: "homeowner", text: `🎉 The homeowner chose your quote (${gbpWhole(pick.quote.price)}) — confirm the start date and book the crew` }];
    }
    notify(db, pick.rooferId, `🎉 You won the job: the homeowner in ${req.town} chose your ${jobTypeLabel(req.jobType).toLowerCase()} quote (${gbpWhole(pick.quote.price)}) — confirm the start date and book the crew`, job ? `/r/jobs/${job.id}` : "/r/enquiries", "action", ["owner", "office"]);
    for (const o of req.offers) {
      if (o === pick) continue;
      if (o.status === "accepted") {
        Object.assign(o, { outcome: "not_chosen", outcomeAt: now });
        releaseRoofer(db, o, now, "The homeowner chose another roofer — job closed, nothing more to do");
        notify(db, o.rooferId, `The homeowner in ${req.town} chose another roofer for their ${jobTypeLabel(req.jobType).toLowerCase()} — nothing more to do${o.visitAt && Date.parse(o.visitAt) > Date.now() ? " (your survey is called off)" : ""}. Thanks for quoting.`, "/r/enquiries", "info", ["owner", "office"]);
      } else if (o.status === "sent") {
        o.status = "withdrawn";
        notify(db, o.rooferId, `The homeowner in ${req.town} has chosen a roofer for their ${jobTypeLabel(req.jobType).toLowerCase()} — the enquiry is closed`, "/r/enquiries", "info", ["owner", "office"]);
      }
    }
    req.timeline.push({ at: now, text: `You chose ${name(pick.rooferId)} (${gbpWhole(pick.quote.price)}) — they'll confirm the start date` });
    return "";
  });
  return err ? fail(err) : { ok: true };
}

/** Homeowner: after an emergency is made safe — confirm it's fine, or report it isn't (goes to the roofer as urgent). */
export async function answerMadeSafe(token: string, ok: boolean, problem: string): Promise<Result> {
  if (typeof token !== "string" || typeof ok !== "boolean" || typeof problem !== "string") return fail("Invalid request.");
  const text = problem.trim().slice(0, 600);
  if (!ok && text.length < 5) return fail("Tell the roofer what's still wrong.");
  const k = await myKey();
  const err = await mutateDb((db) => {
    const h = db.homeowners.find((x) => x.key === k);
    const req = db.serviceRequests.find((x) => x.token === token);
    if (!k || !req || !h || req.homeownerId !== h.id) return "Only the person who sent this request can answer.";
    const offer = req.offers.find((o) => o.status === "accepted");
    const job = offer?.jobId ? db.jobs.find((j) => j.id === offer.jobId) : undefined;
    if (!job?.callout?.madeSafeAt) return "Your roofer hasn't marked it as made safe yet.";
    if (job.callout.homeownerOkAt) return "You've already confirmed it.";
    // After a temporary fix the permanent repair is its own job — problems with it go to the roofer directly
    if (job.callout.followUp && job.status !== "quoted") return "Your permanent repair is under way — call your roofer about it.";
    const now = new Date().toISOString();
    if (ok) {
      job.callout = { ...job.callout, homeownerOkAt: now, homeownerIssue: undefined };
      req.timeline.push({ at: now, text: "You confirmed it's sorted — thank you" });
      notify(db, job.rooferId, `${job.ref}: the homeowner confirmed the emergency is sorted 👍`, `/r/jobs/${job.id}`, "info", ["owner", "office"]);
    } else {
      job.callout = { ...job.callout, homeownerIssue: { at: now, text } };
      if (job.status === "complete") { job.status = "in_progress"; job.completedAt = undefined; }
      job.log = [...(job.log ?? []), { at: now, by: "homeowner", text: `Homeowner says it's still not right: ${text}` }];
      req.timeline.push({ at: now, text: "You told the roofer it's still not right" });
      notify(db, job.rooferId, `⚠️ ${job.ref}: the homeowner says it's still not right: "${text.slice(0, 120)}" — call them and go back.`, `/r/jobs/${job.id}`, "warning");
    }
    return "";
  });
  return err ? fail(err) : { ok: true };
}
