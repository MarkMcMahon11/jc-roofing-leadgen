"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { randomBytes } from "crypto";
import { act, fail, no, nextId, type Result } from "../act";
import { mutateDb } from "../store";
import { SESSION_COOKIE, demoMode, signSession } from "../session";
import { canManage, companyName } from "./common";
import { assignCrew } from "./assign";

/** Owner / office: set the crew on a job; everyone added or removed is told automatically. */
export async function setCrew(jobId: string, crewIds: string[]): Promise<Result> {
  if (typeof jobId !== "string" || !Array.isArray(crewIds) || crewIds.length > 30 || crewIds.some((w) => typeof w !== "string")) return fail("Invalid request.");
  let summary = "";
  const r = await act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can assign crew.");
    const job = db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
    if (job.status === "complete" || job.status === "cancelled") no("This job is finished.");
    if (crewIds.some((w) => !db.workers.some((x) => x.id === w && x.rooferId === org.id && x.active))) no("Unknown crew member.");
    const { added, removed } = assignCrew(db, job, crewIds, now, companyName(org));
    summary = `${added.length} added, ${removed.length} removed — they've been told`;
  });
  return r.ok ? { ok: true, id: summary } : r;
}

/** Owner / office: make (or remake) a personal link for an employee to create their own account. */
export async function createInvite(workerId: string): Promise<Result> {
  if (typeof workerId !== "string") return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can invite staff.");
    const w = db.workers.find((x) => x.id === workerId && x.rooferId === org.id) ?? no("Unknown crew member.");
    w.invite = { token: randomBytes(18).toString("base64url"), createdAt: now };
    return w.invite.token;
  });
}

/** The employee opens their link and joins: an account linked to their crew record, then signed in. */
export async function claimInvite(token: string) {
  if (typeof token !== "string" || token.length < 16) redirect("/");
  if (!demoMode()) redirect("/"); // real sign-up (email / phone + password) replaces this before live use
  const uid = await mutateDb((db) => {
    const w = db.workers.find((x) => x.invite?.token === token && x.active);
    if (!w) return null;
    let u = db.users.find((x) => x.workerId === w.id && x.orgId === w.rooferId);
    if (!u) {
      u = { id: nextId(db, "u"), orgId: w.rooferId, name: w.name, role: "crew", workerId: w.id };
      db.users.push(u);
    }
    w.invite = undefined; // one use
    return u.id;
  });
  if (!uid) redirect("/join/expired");
  (await cookies()).set(SESSION_COOKIE, await signSession(uid), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 30 * 86400 });
  redirect("/r");
}
