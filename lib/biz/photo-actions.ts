"use server";
import { randomBytes } from "crypto";
import { headers } from "next/headers";
import { act, fail, no, type Result } from "../act";
import { getDb } from "../store";
import { currentUserId } from "../auth";
import { savePhoto } from "../photos";
import { canManage, companyName, customerOf, queueMessage } from "./common";
import type { JobPhoto } from "../types";

const STAGES: JobPhoto["stage"][] = ["before", "during", "after", "damage"];
const MAX_PHOTOS = 80;

/** Upload one job photo (the phone sends several one after another). Any roofer role, own jobs only. */
export async function uploadJobPhoto(jobId: string, stage: string, caption: string, photoBase64: string): Promise<Result> {
  if (typeof jobId !== "string" || typeof stage !== "string" || typeof caption !== "string" || typeof photoBase64 !== "string") return fail("Invalid request.");
  if (!STAGES.includes(stage as JobPhoto["stage"])) return fail("Pick before, during, after or damage.");
  if (photoBase64.length > 3_500_000) return fail("That photo is too big. Take it again.");
  const bytes = Buffer.from(photoBase64, "base64");
  if (bytes.length < 1000 || bytes.length > 2_500_000 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return fail("That photo didn't come through. Take it again.");
  // Check the job belongs to this person's company before storing anything.
  const uid = await currentUserId();
  const db = await getDb();
  const user = db.users.find((u) => u.id === uid);
  const job = db.jobs.find((j) => j.id === jobId);
  if (!user || !job || user.orgId !== job.rooferId) return fail("Job not found.");
  if (user.role === "crew" && job.status === "quoted") return fail("Job not found.");
  if (job.photos.length >= MAX_PHOTOS) return fail(`This job already has ${MAX_PHOTOS} photos.`);
  const key = `job-${jobId.replace(/[^A-Za-z0-9]/g, "")}-${Date.now()}-${randomBytes(4).toString("hex")}.jpg`;
  try {
    await savePhoto(key, bytes);
  } catch (e) {
    console.error("[job-photo]", e);
    return fail("Couldn't save the photo. Check signal and try again.");
  }
  return act((db2, { user: u, org }, now) => {
    const j = db2.jobs.find((x) => x.id === jobId && x.rooferId === org.id) ?? no("Job not found.");
    if (j.photos.length >= MAX_PHOTOS) no(`This job already has ${MAX_PHOTOS} photos.`);
    j.photos.push({ key, stage: stage as JobPhoto["stage"], at: now, by: u.id, caption: caption.trim().slice(0, 120) || undefined });
  });
}

/** Remove a photo from the job (owner/office, or whoever took it). The file stays in storage. */
export async function removeJobPhoto(jobId: string, key: string): Promise<Result> {
  if (typeof jobId !== "string" || typeof key !== "string") return fail("Invalid request.");
  return act((db, { user, org }) => {
    const j = db.jobs.find((x) => x.id === jobId && x.rooferId === org.id) ?? no("Job not found.");
    const p = j.photos.find((x) => x.key === key) ?? no("Photo not found.");
    if (!canManage(user.role) && p.by !== user.id) no("Only the office or whoever took it can remove a photo.");
    j.photos = j.photos.filter((x) => x.key !== key);
  });
}

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? "http" : "https");
  return process.env.PUBLIC_SITE_URL?.replace(/\/+$/, "") ?? `${proto}://${host}`;
}

/** Make (or reuse) the customer's private report link and queue a message to them with it. Owner/office. */
export async function sendCustomerReport(jobId: string, newLink = false): Promise<Result> {
  if (typeof jobId !== "string" || typeof newLink !== "boolean") return fail("Invalid request.");
  const base = await origin();
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can send reports.");
    const j = db.jobs.find((x) => x.id === jobId && x.rooferId === org.id) ?? no("Job not found.");
    if (j.status === "quoted" || j.status === "cancelled") no("Reports are for booked, on-site or finished jobs.");
    if (!j.reportToken || newLink) j.reportToken = randomBytes(18).toString("base64url");
    const c = customerOf(db, j) ?? no("This job has no customer.");
    const link = `${base}/report/${j.reportToken}`;
    const name = companyName(org);
    const first = c.name.split(" ")[0] || c.name;
    if (c.phone.trim()) queueMessage(db, { orgId: org.id, channel: "sms", to: c.phone, toName: c.name, body: `Hi ${first}, here's the report for your roof job (${j.title}) from ${name}, with photos${j.guarantee ? " and your guarantee" : ""}: ${link}`, reason: "customer job report", ref: j.id }, now);
    else if (c.email.trim()) queueMessage(db, { orgId: org.id, channel: "email", to: c.email, toName: c.name, subject: `Your roof job report — ${name}`, body: `Hi ${first},\n\nHere's the report for your job (${j.title}), with before and after photos${j.guarantee ? " and your guarantee certificate" : ""}:\n${link}\n\nThanks,\n${name}`, reason: "customer job report", ref: j.id }, now);
    else no("Add a phone number or email for the customer first.");
  });
}

/** Issue the workmanship guarantee (owner/office, finished jobs). */
export async function issueGuarantee(jobId: string, years: number): Promise<Result> {
  if (typeof jobId !== "string" || !Number.isInteger(years) || years < 1 || years > 50) return fail("Guarantee must be 1–50 years.");
  return act((db, { user, org }, now) => {
    if (!canManage(user.role)) no("Only the owner or office can issue guarantees.");
    const j = db.jobs.find((x) => x.id === jobId && x.rooferId === org.id) ?? no("Job not found.");
    if (j.status !== "complete") no("Finish the job before issuing the guarantee.");
    j.guarantee = { issuedAt: now, years, manufacturerRegistered: j.guarantee?.manufacturerRegistered ?? false };
  });
}

export async function setManufacturerRegistered(jobId: string, registered: boolean): Promise<Result> {
  if (typeof jobId !== "string" || typeof registered !== "boolean") return fail("Invalid request.");
  return act((db, { user, org }) => {
    if (!canManage(user.role)) no("Only the owner or office can change this.");
    const j = db.jobs.find((x) => x.id === jobId && x.rooferId === org.id) ?? no("Job not found.");
    if (!j.guarantee) no("Issue the guarantee first.");
    j.guarantee!.manufacturerRegistered = registered;
  });
}
