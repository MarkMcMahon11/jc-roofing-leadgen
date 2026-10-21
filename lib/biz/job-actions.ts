"use server";
import { z } from "zod";
import { act, fail, no, nextId, type Result } from "../act";
import { canManage } from "./common";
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
      id: nextId(db, "j"), rooferId: org.id, customerId: c.id, ref: `${org.id.slice(0, 3).toUpperCase()}-${n}`, title: v.title || ({ reslate: "Re-slate", retile: "Re-tile", repair: "Roof repair", flat: "Flat roof (GRP)", gutters: "Gutters & fascias", chimney: "Chimney rebuild", leadwork: "Leadwork", insurance: "Storm damage (insurance)" } as const)[v.type],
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
    if (!canManage(user.role) && !(user.role === "crew" && ((job.status === "booked" && status === "in_progress") || (job.status === "in_progress" && status === "complete")))) no("Not allowed.");
    if (status === "booked" && !job.startDate) no("Set a start date first.");
    job.status = status;
    if (status === "complete") job.completedAt = now;
    if (job.status !== "complete") job.completedAt = undefined;
  });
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
  const r = await act((db, { user, org }) => {
    if (!(org.kind === "platform" || (org.kind === "roofer" && canManage(user.role)))) no("Only the owner or office can run this.");
    const x = runAutomations(db, Date.now(), org.kind === "roofer" ? org.id : undefined);
    summary = `${x.chases} payment chases, ${x.customerMessages} customer messages, ${x.safetyReminders} safety reminders, ${x.notifications} new notifications`;
  });
  if (!r.ok) return r;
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
