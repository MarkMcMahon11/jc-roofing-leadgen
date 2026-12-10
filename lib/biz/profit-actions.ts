"use server";
import { act, fail, no, nextId, notify, type Result } from "../act";
import { canManage, companyName } from "./common";
import { jobMaterials } from "./profit";
import type { Leftover } from "../types";

const ACTIONS: Leftover["action"][] = ["return", "next_job", "store"];

/** Log materials left over from a job and what happens to them. Owner/office. */
export async function logLeftover(jobId: string, supplierId: string, sku: string, qty: number, action: string, toJobId = ""): Promise<Result> {
  if ([jobId, supplierId, sku, action, toJobId].some((x) => typeof x !== "string")) return fail("Invalid request.");
  if (!Number.isInteger(qty) || qty < 1 || qty > 100_000) return fail("Enter how many are left (a whole number).");
  if (!ACTIONS.includes(action as Leftover["action"])) return fail("Choose what to do with them.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can log leftovers.");
    const job = db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
    const item = jobMaterials(db, job).find((m) => m.supplierId === supplierId && m.sku === sku) ?? no("That item wasn't ordered for this job.");
    const already = db.leftovers.filter((l) => l.jobId === job.id && l.supplierId === supplierId && l.sku === sku).reduce((s, l) => s + l.qty, 0);
    if (qty + already > item.qty) no(`Only ${item.qty - already} left to log of the ${item.qty} ordered.`);
    let toJob: string | undefined;
    if (action === "next_job") {
      const next = db.jobs.find((j) => j.id === toJobId && j.rooferId === org.id && j.id !== job.id && (j.status === "quoted" || j.status === "booked" || j.status === "in_progress"));
      if (!next) no("Pick the job they're going to.");
      toJob = next!.id;
    }
    const l: Leftover = { id: nextId(db, "lo"), rooferId: org.id, jobId: job.id, supplierId, sku, qty, action: action as Leftover["action"], toJobId: toJob, status: action === "return" ? "requested" : "logged", at: now };
    db.leftovers.push(l);
    if (action === "return") {
      notify(db, supplierId, `${companyName(org)} want to return ${qty} × ${item.name} (order ${item.orderId}, job ${job.ref}) for credit`, `/s/orders/${item.orderId}`, "action", ["manager", "counter"]);
    }
    return l.id;
  });
}

/** Mark a leftover dealt with (returned and credited, used, or put away). */
export async function markLeftoverDone(leftoverId: string): Promise<Result> {
  if (typeof leftoverId !== "string") return fail("Invalid request.");
  return act((db, { user, org }) => {
    if (!canManage(user.role)) no("Only the owner or office can do that.");
    const l = db.leftovers.find((x) => x.id === leftoverId && x.rooferId === org.id) ?? no("Not found.");
    l.status = "done";
  });
}

/** Remove a leftover logged by mistake (not once a return has been asked for). */
export async function removeLeftover(leftoverId: string): Promise<Result> {
  if (typeof leftoverId !== "string") return fail("Invalid request.");
  return act((db, { user, org }) => {
    if (!canManage(user.role)) no("Only the owner or office can do that.");
    const l = db.leftovers.find((x) => x.id === leftoverId && x.rooferId === org.id) ?? no("Not found.");
    if (l.status === "requested") no("The supplier has already been asked about this return. Mark it done once credited.");
    db.leftovers = db.leftovers.filter((x) => x.id !== leftoverId);
  });
}
