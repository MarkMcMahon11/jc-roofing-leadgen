"use server";
// A roofer's own instant-quote page (/quote/<roofer id>), brought over from the original roofer app. The customer gets a
// price from that roofer's own prices, the lead lands straight in the roofer's Enquiries (sent to them only, never to
// other roofers), and the customer can book a free inspection into the roofer's diary themselves.
import { cookies, headers } from "next/headers";
import { createHash, randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { act, fail, nextId, no, notify, type Result } from "../act";
import { getDb, mutateDb } from "../store";
import { LEGAL_VERSION } from "../legal";
import { canManage, queueMessage } from "./common";
import { earliestFreeDay, isLive } from "./marketplace";
import { openJob } from "./open-job";
import { measureRoof } from "../roof-measure";
import { deliverSoon } from "../deliver";
import {
  HOME, ROOF_M2, SERVICE_INFO, detailsLine, earliestStart, inArea, londonTime, optLabel, pageOf, parsePageQuote, parseQuotePageSettings,
  priceRange, slotProblem, takenSlots, jobTypeFor,
} from "../quotepage";
import type { PageEstimate, ServiceRequest } from "../types";

const COOKIE = "rl_home";
const gbp = (n: number) => `£${n.toLocaleString("en-GB")}`;
const whenText = (t: number) => new Date(t).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? "http" : "https");
  return (process.env.PUBLIC_SITE_URL ?? process.env.APP_URL)?.replace(/\/+$/, "") || `${proto}://${host}`;
}

export type PageQuoteResult =
  | { ok: true; token?: string; estimate: PageEstimate; outOfArea?: boolean }
  | { ok: false; error: string; field?: string };

/** Public: work out the customer's price and send the lead to this roofer. The price is always worked out here, never trusted from the browser. */
export async function pageQuote(rooferId: string, raw: unknown): Promise<PageQuoteResult> {
  if (typeof rooferId !== "string") return { ok: false, error: "Invalid request." };
  const db0 = await getDb();
  const org = db0.orgs.find((o) => o.id === rooferId && o.kind === "roofer");
  const p = org ? pageOf(org) : null;
  if (!org || !p?.on) return { ok: false, error: "This quote page isn't taking enquiries right now." };
  const parsed = parsePageQuote(raw, p);
  if (!parsed.ok) return { ok: false, error: parsed.error, field: parsed.field };
  const q = parsed.value;
  const covered = inArea(q.postcode, p.areas);
  const measured = covered && q.service === "roof" ? await measureRoof(q.address, q.postcode) : null;
  const roofM2 = measured ?? ROOF_M2[q.propertyType];
  const price = priceRange(q, p, roofM2, measured !== null);
  const nowMs = Date.now();
  const estimate: PageEstimate = {
    service: q.service, details: detailsLine(q, p), propertyType: q.propertyType, homeAge: q.homeAge, listed: q.listed, urgency: q.urgency, postcode: q.postcode,
    ...(price ? { low: price.low, high: price.high, basis: price.basis } : { basis: "needs a look first", noPrice: true }),
    ...(q.service === "roof" ? { roofM2, measured: measured !== null, material: q.material } : {}),
    earliestStart: earliestStart(q.service, p, earliestFreeDay(db0, org.id, nowMs, false), nowMs),
    inArea: covered, ...(p.paused ? { waitlist: true } : {}),
  };
  // Outside the areas this roofer covers: nothing is kept, and the page points the customer to the network's other verified roofers.
  if (!covered) return { ok: true, estimate, outOfArea: true };
  // The hidden "website" box is only ever filled in by bots: they get a price and nothing is saved or sent.
  const trap = (raw as Record<string, unknown>).website;
  if (typeof trap === "string" && trap.trim()) return { ok: true, estimate };

  const hdr = await headers();
  const ip = (hdr.get("x-forwarded-for") ?? "").split(",")[0].trim() || hdr.get("x-real-ip") || "unknown";
  const ipHash = createHash("sha256").update(`rooflink|${ip}`).digest("hex").slice(0, 24);
  const digits = q.phone.slice(-10);
  const jar = await cookies();
  const k = jar.get(COOKIE)?.value || randomBytes(24).toString("base64url");
  const base = await origin();
  const label = SERVICE_INFO[q.service].label;
  const res = await mutateDb((db): { token: string } | { error: string } => {
    const roofer = db.orgs.find((o) => o.id === org.id);
    if (!roofer || !pageOf(roofer).on) return { error: "This quote page isn't taking enquiries right now." };
    // Same spam limits as Find a verified roofer: per device, phone number and connection, and per roofer per hour.
    const day = db.serviceRequests.filter((r) => nowMs - Date.parse(r.createdAt) < 86_400_000);
    let h = db.homeowners.find((x) => x.key === k);
    const samePhone = new Set(db.homeowners.filter((x) => x.phone.replace(/\D/g, "").slice(-10) === digits).map((x) => x.id));
    if (day.filter((r) => (h && r.homeownerId === h.id) || samePhone.has(r.homeownerId) || r.ipHash === ipHash).length >= 5) return { error: "You've asked for 5 prices today. Please wait for the roofer to get back to you, or give them a call." };
    if (day.filter((r) => nowMs - Date.parse(r.createdAt) < 3_600_000 && r.offers.some((o) => o.rooferId === org.id)).length >= 15) return { error: `${roofer.short} is getting a lot of enquiries right now. Please try again shortly${roofer.phone ? ` or call them on ${roofer.phone}` : ""}.` };
    if (db.serviceRequests.filter((r) => isLive(r, nowMs)).length > 2000) return { error: "We're very busy right now. Please try again later." };
    const now = new Date(nowMs).toISOString();
    if (!h) { h = { id: nextId(db, "h"), key: k, name: q.name, phone: q.phone, email: q.email, address: q.address, town: q.town, createdAt: now }; db.homeowners.push(h); }
    Object.assign(h, { name: q.name, phone: q.phone, email: q.email, address: `${q.address}, ${q.postcode}`, town: q.town, consentVersion: LEGAL_VERSION });
    const urgent = q.urgency === "urgent";
    const priceText = estimate.noPrice ? "no price shown (needs a look)" : `${gbp(estimate.low!)} – ${gbp(estimate.high!)} shown (${estimate.basis})`;
    const description = [
      `${label}: ${estimate.details}.`,
      `${optLabel(HOME.propertyType, q.propertyType)}, built ${optLabel(HOME.homeAge, q.homeAge).toLowerCase()}, listed or conservation area: ${optLabel(HOME.listed, q.listed).toLowerCase()}.`,
      `${optLabel(HOME.urgency, q.urgency)}.`,
      q.notes && q.service !== "other" ? q.notes : "",
    ].filter(Boolean).join(" ");
    const r: ServiceRequest = {
      id: nextId(db, "sr"), token: randomBytes(18).toString("base64url"), homeownerId: h.id, kind: "quote", jobType: jobTypeFor(q, p),
      town: q.town, address: `${q.address}, ${q.postcode}`, description: description.slice(0, 1200), ipHash, createdAt: now, status: "open",
      offers: [{ rooferId: org.id, status: "sent" }], source: "page", estimate,
      timeline: [{ at: now, text: `Instant price from ${roofer.short}'s quote page: ${estimate.noPrice ? "they'll be in touch with a price" : `${gbp(estimate.low!)} – ${gbp(estimate.high!)}`}${estimate.waitlist ? " · on their waiting list" : ""}` }],
    };
    db.serviceRequests.push(r);
    notify(db, org.id, `${urgent ? "🚨 Urgent lead (leaking)" : "New lead"} from your quote page: ${label.toLowerCase()} in ${q.town} for ${q.name} — ${priceText}${estimate.waitlist ? " · waiting list" : ""}. Open Enquiries to book them in.`, "/r/enquiries", urgent ? "warning" : "action", ["owner", "office"]);
    // The customer's copy of their price (queued: texts and emails go out once sending is switched on)
    const first = q.name.split(" ")[0];
    const link = `${base}/find/r/${r.token}`;
    const next = estimate.waitlist ? `We're fully booked at the moment, so you're on our waiting list and we'll be in touch as soon as we have space.` : `Book your free inspection or follow your enquiry here: ${link}`;
    const sms = estimate.noPrice
      ? `${roofer.short}: thanks ${first}, we've got your enquiry and will be in touch with a price. ${next}`
      : `${roofer.short}: thanks ${first}. Your estimate for ${label.toLowerCase()} is ${gbp(estimate.low!)} – ${gbp(estimate.high!)}. The final price is confirmed at a free inspection. ${next}`;
    queueMessage(db, { orgId: org.id, channel: "sms", to: q.phone, toName: q.name, body: sms, reason: "quote page estimate", ref: r.id }, now);
    queueMessage(db, {
      orgId: org.id, channel: "email", to: q.email, toName: q.name, subject: `Your ${label.toLowerCase()} estimate from ${roofer.name}`, reason: "quote page estimate", ref: r.id,
      body: [
        `Hi ${first},`, "",
        `Thanks for asking ${roofer.name} for a price.`, "",
        `Job: ${label} — ${estimate.details}`, `Property: ${q.address}, ${q.postcode}`,
        estimate.noPrice ? "Price: we'll look at what you need and come back to you." : `Estimate: ${gbp(estimate.low!)} – ${gbp(estimate.high!)} (${estimate.basis})`,
        estimate.waitlist ? "" : `Earliest start: around ${new Date(`${estimate.earliestStart}T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })} (depends on the weather and our work queue)`,
        "", next, "", roofer.phone ? `Questions? Call ${roofer.phone}.` : "", "", roofer.name,
      ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n"),
    }, now);
    return { token: r.token };
  });
  if ("error" in res) return { ok: false, error: res.error };
  jar.set(COOKIE, k, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86400 });
  revalidatePath("/", "layout");
  deliverSoon();
  return { ok: true, token: res.token, estimate };
}

/** Customer: book the free inspection straight into the roofer's diary. The slot is checked again here. Returns the booked time (ISO) as `id`. */
export async function bookInspection(token: string, day: string, time: string): Promise<Result> {
  if (typeof token !== "string" || token.length > 64) return fail("Invalid request.");
  const bad = slotProblem(day, time);
  if (bad) return fail(bad);
  const at = londonTime(day, time);
  const iso = new Date(at).toISOString();
  const k = (await cookies()).get(COOKIE)?.value ?? "";
  const base = await origin();
  const r = await mutateDb((db): string => {
    const req = db.serviceRequests.find((x) => x.token === token);
    const h = k ? db.homeowners.find((x) => x.key === k) : undefined;
    if (!req || !h || req.homeownerId !== h.id || req.source !== "page") return "Only the person who asked for this price can book the inspection.";
    if (req.status === "cancelled") return "This enquiry was cancelled.";
    if (req.estimate?.waitlist) return "You're on the waiting list. The roofer will be in touch when they have space.";
    const offer = req.offers[0];
    const org = db.orgs.find((o) => o.id === offer?.rooferId && o.kind === "roofer");
    if (!offer || !org) return "This roofer is no longer on the network.";
    if (offer.status === "accepted") return offer.visitAt ? `Your inspection is already booked for ${whenText(Date.parse(offer.visitAt))}.` : `${org.short} has already been in touch to arrange a visit.`;
    if (offer.status !== "sent") return `${org.short} can't take this job. Try Find a verified roofer for another local roofer.`;
    if (takenSlots(db.serviceRequests, org.id).includes(iso)) return "That time has just been taken. Please pick another.";
    const now = new Date().toISOString();
    const job = openJob(db, req, offer, org, "customer", now, `Free inspection booked by the customer on your quote page — ${whenText(at)}`);
    Object.assign(offer, { status: "accepted", respondedAt: now, visitAt: iso, jobId: job.id });
    req.status = "accepted";
    req.timeline.push({ at: now, text: `Free inspection booked for ${whenText(at)}` });
    notify(db, org.id, `Inspection booked from your quote page: ${h.name}, ${req.address} — ${whenText(at)}. It's in Jobs as ${job.ref}.`, `/r/jobs/${job.id}`, "action", ["owner", "office"]);
    const first = h.name.split(" ")[0];
    const link = `${base}/find/r/${req.token}`;
    queueMessage(db, { orgId: org.id, channel: "sms", to: h.phone, toName: h.name, reason: "inspection booked", ref: req.id, body: `${org.short}: thanks ${first}, your free inspection is booked for ${whenText(at)} at ${req.address}. About 30 minutes.${org.phone ? ` Need to change it? Call ${org.phone}.` : ""} ${link}` }, now);
    if (h.email) queueMessage(db, { orgId: org.id, channel: "email", to: h.email, toName: h.name, reason: "inspection booked", ref: req.id, subject: `Inspection booked: ${whenText(at)}`, body: `Hi ${first},\n\nYour free roof inspection with ${org.name} is booked for ${whenText(at)} at ${req.address}. It takes about 30 minutes.\n\nIf you can, have your loft hatch clear and any old roof paperwork to hand.\n\n${org.phone ? `Need to change it? Call ${org.phone}.\n` : ""}Follow your enquiry: ${link}\n\n${org.name}` }, now);
    return "";
  });
  if (r) return fail(r);
  revalidatePath("/", "layout");
  deliverSoon();
  return { ok: true, id: iso };
}

/** Roofer (owner/office): change the quote page's prices, areas and waiting times, or switch it on or off. */
export async function saveQuotePage(raw: unknown): Promise<Result> {
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can change the quote page.");
    const r = parseQuotePageSettings(raw, pageOf(org));
    if (!r.ok) return no(r.error);
    org.quotePage = { ...r.value, updatedAt: now, by: user.name };
  });
}
