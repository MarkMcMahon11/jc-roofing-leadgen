"use server";
import { z } from "zod";
import { cookies } from "next/headers";
import { act, fail, no, nextId, notify, type Result } from "../act";
import { canManage, queueMessage } from "./common";
import { getDb } from "../store";
import { SESSION_COOKIE, verifySession } from "../session";
import { signoffLine, type SignoffInput } from "../signoff";
import { dropFiles, prepareSignoff } from "../signoff-store";
import { jobPrefix } from "../format";
import type { Customer, Job } from "../types";

const NewJob = z.object({
  customerName: z.string().trim().min(2, "Customer name").max(80),
  phone: z.string().trim().max(30).default(""),
  email: z.string().trim().max(120).default(""),
  address: z.string().trim().min(4, "Site address").max(160),
  town: z.string().trim().max(60).default(""),
  type: z.enum(["reslate", "retile", "repair", "flat", "gutters", "chimney", "leadwork", "insurance"]),
  title: z.string().trim().max(80).default(""),
  quoteValue: z.number().min(0).max(1_000_000),
  days: z.number().int().min(1).max(60),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  builtBefore2000: z.boolean().default(false),
});

export async function createJob(input: z.input<typeof NewJob>): Promise<Result> {
  const p = NewJob.safeParse(input);
  if (!p.success) { const m = p.error.issues[0]?.message ?? "Check the job"; return fail(/^(Customer name|Site address)$/.test(m) ? `Enter the ${m.toLowerCase()}` : m); }
  const v = p.data;
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can add jobs.");
    const c: Customer = { id: nextId(db, "c"), rooferId: org.id, name: v.customerName, phone: v.phone, email: v.email, address: v.address, town: v.town || org.town, createdAt: now, builtBefore2000: v.builtBefore2000 };
    db.customers.push(c);
    const n = Math.max(300, ...db.jobs.filter((j) => j.rooferId === org.id).map((j) => Number(j.ref.match(/-(\d+)$/)?.[1] ?? 0))) + 1;
    const job: Job = {
      id: nextId(db, "j"), rooferId: org.id, customerId: c.id, ref: `${jobPrefix(org)}-${n}`, title: v.title || ({ reslate: "Re-slate", retile: "Re-tile", repair: "Roof repair", flat: "Flat roof (GRP)", gutters: "Gutters & fascias", chimney: "Chimney rebuild", leadwork: "Leadwork", insurance: "Storm damage (insurance)" } as const)[v.type],
      type: v.type, status: v.startDate ? "booked" : "quoted", address: v.address, town: c.town, quoteValue: user.role === "owner" ? v.quoteValue : 0 /* the price is the owner's to set */, labourDaysQuoted: v.days, days: v.days,
      startDate: v.startDate || undefined, crewIds: [], createdAt: now, photos: [], notes: "",
      asbestos: v.builtBefore2000 ? "survey_booked" : "not_needed", rams: v.startDate ? { signed: [] } : undefined,
    };
    db.jobs.push(job);
    return job.id;
  });
}

export async function setJobStatus(jobId: string, status: Job["status"]): Promise<Result> {
  if (typeof jobId !== "string" || !["quoted", "booked", "in_progress", "complete", "cancelled"].includes(status)) return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    const job = db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
    // Allowed steps; crew can only start a booked job and finish one that's on site.
    const NEXT: Record<Job["status"], Job["status"][]> = {
      quoted: ["booked", "cancelled"], booked: ["in_progress", "quoted", "cancelled"], in_progress: ["complete", "booked", "cancelled"],
      complete: ["in_progress"], cancelled: ["quoted"],
    };
    if (!NEXT[job.status].includes(status)) no(`A job that is ${job.status.replace("_", " ")} can't go to ${status.replace("_", " ")}.`);
    if (status === "complete") no("Use “Job finished” — the customer signs the job off.");
    if (!canManage(user.role) && !(user.role === "crew" && ((job.status === "booked" && status === "in_progress") || (job.status === "in_progress" && status === "complete")))) no("Not allowed.");
    if (status === "booked" && !job.startDate) no("Set a start date first.");
    job.status = status;
    if (status === "complete") job.completedAt = now;
    if (job.status !== "complete") job.completedAt = undefined;
  });
}

/**
 * "Job finished": the homeowner signs the work off on the crew's phone (or, if they're not there, the crew say why).
 * The office / owner are told, and the customer gets a short thank-you confirming what they signed.
 */
export async function finishJob(jobId: string, input: SignoffInput): Promise<Result> {
  if (typeof jobId !== "string") return fail("Invalid request.");
  const db0 = await getDb();
  const uid = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  const u = db0.users.find((x) => x.id === uid);
  const j0 = db0.jobs.find((j) => j.id === jobId);
  if (!u || !j0 || j0.rooferId !== u.orgId) return fail("Job not found.");
  if (j0.status !== "in_progress") return fail("Only a job that's on site can be finished.");
  if (!canManage(u.role) && u.role !== "crew") return fail("Not allowed.");
  const p = await prepareSignoff(`${jobId}-signoff`, input, { allowUnsigned: true, photo: "optional", nobodyName: "Customer not there" });
  if (!p.ok) return fail(p.error);
  const r = await act((db, { user, org }, now) => {
    const job = db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
    if (job.status !== "in_progress") no("Only a job that's on site can be finished.");
    if (!canManage(user.role) && user.role !== "crew") no("Not allowed.");
    const h = p.build(user.id, now);
    job.status = "complete";
    job.completedAt = now;
    job.signoff = h;
    const line = signoffLine(h, "signed off");
    job.log = [...(job.log ?? []), { at: now, by: user.id, text: `Job finished — ${line}` }].slice(-200);
    notify(db, org.id, `${h.allGood ? "✍️" : "⚠️"} ${job.ref} ${job.title} finished — ${line}`, `/r/records/job/${job.id}`, h.allGood ? "info" : "warning", ["owner", "office"]);
    const c = db.customers.find((x) => x.id === job.customerId);
    if (c && !h.unsigned) {
      const first = c.name.trim().split(/\s+/)[0] || "there";
      const body = `Thanks ${first} — you signed off your roof job (${job.title}) with ${org.short}${h.allGood ? "" : `, noting: ${(h.note ?? "").slice(0, 120)}. We'll be in touch to sort it`}. Your report and paperwork will follow.`;
      if (c.phone.trim()) queueMessage(db, { orgId: org.id, channel: "sms", to: c.phone, toName: c.name, body, reason: "job signed off", ref: job.id }, now);
      else if (c.email.trim()) queueMessage(db, { orgId: org.id, channel: "email", to: c.email, toName: c.name, subject: `Your roof job — signed off`, body, reason: "job signed off", ref: job.id }, now);
    }
  });
  if (!r.ok) await dropFiles(p.files);
  return r;
}

export async function updateJob(jobId: string, v: { startDate?: string; days?: number; crewIds?: string[]; notes?: string }): Promise<Result> {
  if (typeof jobId !== "string") return fail("Invalid request.");
  return act((db, { user, org }) => {
    if (!canManage(user.role)) no("Only the owner or office can change the job plan.");
    const job = db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
    if (v.startDate !== undefined) {
      if (typeof v.startDate !== "string" || (v.startDate && !/^\d{4}-\d{2}-\d{2}$/.test(v.startDate))) no("Pick a date.");
      job.startDate = v.startDate || undefined;
      if (!job.startDate && job.status === "booked") job.status = "quoted"; // no date = not booked
    }
    if (v.notes !== undefined && typeof v.notes !== "string") no("Invalid notes.");
    if (v.days !== undefined) {
      if (!Number.isInteger(v.days) || v.days < 1 || v.days > 60) no("Days must be 1–60.");
      job.days = v.days;
    }
    if (v.crewIds !== undefined) {
      if (!Array.isArray(v.crewIds) || v.crewIds.some((w) => !db.workers.some((x) => x.id === w && x.rooferId === org.id))) no("Unknown crew member.");
      job.crewIds = [...new Set(v.crewIds)];
    }
    if (v.notes !== undefined) job.notes = String(v.notes).slice(0, 2000);
  });
}

/** Demo / owner: run the daily automations now instead of waiting for the morning run. */
export async function runAutomationsNow(): Promise<Result> {
  const { runAutomations } = await import("./automate");
  let summary = "";
  let cvFiles: string[] = [];
  const r = await act((db, { user, org }) => {
    if (!(org.kind === "platform" || (org.kind === "roofer" && canManage(user.role)))) no("Only the owner or office can run this.");
    const x = runAutomations(db, Date.now(), org.kind === "roofer" ? org.id : undefined);
    cvFiles = x.cvFiles;
    summary = `${x.chases} payment chases, ${x.customerMessages} customer messages, ${x.safetyReminders} safety reminders, ${x.notifications} new notifications, ${x.morningTexts} morning texts${x.statementsDrafted || x.statementChases ? `, ${x.statementsDrafted} trade statements drafted, ${x.statementChases} statement reminders` : ""}`;
  });
  if (!r.ok) return r;
  if (cvFiles.length) await (await import("../cv-files")).deleteCvs(cvFiles); // deleted applications' CVs
  // Weather Watch needs the live forecast, fetched outside the save.
  const { loadMapWeather, placeOf } = await import("./weathermap");
  const { weatherWatch } = await import("./weatherwatch");
  const wx = await loadMapWeather();
  let warned = 0;
  const w = await act((db, { org }) => {
    // Only this company's jobs when a roofer presses the button; everyone when the system owner does.
    warned = weatherWatch(db, Date.now(), wx.grid, (j) => placeOf(j.town, j.id), org.kind === "roofer" ? org.id : undefined);
  });
  return w.ok ? { ok: true, id: `${summary}, ${warned} weather warnings` } : w;
}
