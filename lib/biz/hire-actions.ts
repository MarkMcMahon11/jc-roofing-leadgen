"use server";
import { z } from "zod";
import { act, fail, no, nextId, type Result } from "../act";
import { canManage, queueMessage } from "./common";
import { ymd } from "../format";
import type { Hire } from "../types";

const Id = z.string().min(1).max(60);
const HireIn = z.object({
  item: z.string().trim().min(2, "What's on hire").max(80),
  company: z.string().trim().min(2, "Hire company").max(80),
  jobId: Id.optional().or(z.literal("")),
  onHire: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "On-hire date"),
  dailyRate: z.number({ message: "Daily rate" }).min(0).max(5000),
});

export async function addHire(input: z.input<typeof HireIn>): Promise<Result> {
  const p = HireIn.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the hire.");
  const v = p.data;
  return act((db, { user, org }) => {
    if (org.kind !== "roofer" || user.role !== "owner") no("Only the owner can add hires (they carry daily rates).");
    if (v.jobId && !db.jobs.some((j) => j.id === v.jobId && j.rooferId === org.id)) no("Job not found.");
    const h: Hire = { id: nextId(db, "h"), rooferId: org.id, item: v.item, company: v.company, jobId: v.jobId || undefined, onHire: v.onHire, dailyRate: v.dailyRate };
    db.hires.push(h);
    return h.id;
  });
}

/** Off-hire today and queue the off-hire request to the hire company. */
export async function offHire(hireId: string): Promise<Result> {
  if (!Id.safeParse(hireId).success) return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can off-hire.");
    const h = db.hires.find((x) => x.id === hireId && x.rooferId === org.id) ?? no("Hire not found.");
    if (h.offHire) no("Already off-hired.");
    const today = ymd(Date.parse(now));
    h.offHire = today < h.onHire ? h.onHire : today;
    const job = h.jobId ? db.jobs.find((j) => j.id === h.jobId) : undefined;
    queueMessage(db, {
      orgId: org.id, channel: "email", to: "hire company", toName: h.company, subject: `Off-hire: ${h.item}`,
      body: `Please off-hire the ${h.item} from today (${h.offHire})${job ? ` at ${job.address} (our ref ${job.ref})` : ""} and arrange collection. Thanks, ${org.name}`,
      reason: "off-hire request", ref: h.id,
    }, now);
  });
}
