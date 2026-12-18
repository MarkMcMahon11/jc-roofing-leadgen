import "server-only";
// Accepting an enquiry (Find a verified roofer, or the roofer's own quote page): the homeowner becomes the roofer's
// customer, with a quoted job in their Jobs list. Shared by the marketplace and the quote page.
import { nextId, no } from "../act";
import { jobTypeLabel } from "./marketplace";
import { jobPrefix } from "../format";
import type { Customer, Db, Job, Org, RequestOffer, ServiceRequest } from "../types";

const gbp = (n: number) => `£${n.toLocaleString("en-GB")}`;
/** The instant price a quote-page customer was shown, for the job's notes. */
const price = (r: ServiceRequest) => (r.estimate && !r.estimate.noPrice ? ` Instant price shown: ${gbp(r.estimate.low ?? 0)} – ${gbp(r.estimate.high ?? 0)} (${r.estimate.basis}).` : "");

/** Accepting an enquiry: the homeowner becomes this roofer's customer, with a quoted job in their Jobs list. */
export function openJob(db: Db, req: ServiceRequest, offer: RequestOffer, org: Org, by: string, now: string, logText: string): Job {
  const h = db.homeowners.find((x) => x.id === req.homeownerId) ?? no("The homeowner has removed their details.");
  const c: Customer = { id: nextId(db, "c"), rooferId: org.id, name: h.name, phone: h.phone, email: h.email, address: req.address, town: req.town, createdAt: now, homeownerId: h.id };
  db.customers.push(c);
  const n = Math.max(300, ...db.jobs.filter((j) => j.rooferId === org.id).map((j) => Number(j.ref.match(/-(\d+)$/)?.[1] ?? 0))) + 1;
  const job: Job = {
    id: nextId(db, "j"), rooferId: org.id, customerId: c.id, ref: `${jobPrefix(org)}-${n}`, title: jobTypeLabel(req.jobType), type: req.jobType,
    requestId: req.id, status: "quoted", address: req.address, town: req.town, quoteValue: 0, labourDaysQuoted: 1, days: 1, crewIds: [], createdAt: now, photos: [],
    notes: `${req.kind === "emergency" ? "EMERGENCY — " : ""}${req.source === "page" ? "From your quote page" : "From Find a verified roofer"}: ${req.description}${price(req)}`.slice(0, 2000),
    log: [{ at: now, by, text: logText }],
  };
  db.jobs.push(job);
  offer.jobId = job.id;
  return job;
}

