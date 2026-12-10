"use server";
// Owner decisions on Money watch: approve / reject held staff orders, and verify (or flag) each finding.
import { act, fail, no, notify, type Result } from "../act";
import { insertOrder } from "./order-create";
import { moneyWatch } from "./moneywatch";
import { requestOfJob } from "./marketplace";
import { ymd } from "../format";
import type { Db, Org } from "../types";

/** Keep the audit trail bounded: the newest 500 checks per company. */
const trim = (db: Db, orgId: string) => { const mine = db.moneyChecks.filter((c) => c.orgId === orgId); if (mine.length > 500) { const drop = new Set(mine.slice(0, mine.length - 500)); db.moneyChecks = db.moneyChecks.filter((c) => !drop.has(c)); } };
const tellHomeowner = (db: Db, org: Org, jobId: string | undefined, text: string, now: string) => { const job = jobId ? db.jobs.find((j) => j.id === jobId) : undefined; const req = job ? requestOfJob(db, job) : undefined; if (req) req.timeline.push({ at: now, text: `${org.short}: ${text}` }); };

const ownerOnly = (role: string, kind: string) => {
  if (!((kind === "roofer" && role === "owner") || (kind === "supplier" && role === "manager"))) no("Only the owner checks money.");
};

/** Owner: send a held order to the supplier (as placed by the person who asked). */
export async function approveHeldOrder(holdId: string): Promise<Result> {
  if (typeof holdId !== "string") return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    ownerOnly(user.role, org.kind);
    const h = db.heldOrders.find((x) => x.id === holdId && x.rooferId === org.id) ?? no("Not found.");
    if (h.status !== "waiting") no("Already decided.");
    const supplier = db.orgs.find((o) => o.id === h.supplierId) ?? no("Supplier not found.");
    const placer = db.users.find((u) => u.id === h.by) ?? user;
    // A date that passed while it waited moves to tomorrow (the supplier is told in the notes)
    const tomorrow = ymd(Date.parse(now) + 86_400_000);
    const late = h.order.neededBy < tomorrow;
    const o = insertOrder(db, placer, org, supplier, { ...h.order, neededBy: late ? tomorrow : h.order.neededBy, notes: `${h.order.notes ? `${h.order.notes} · ` : ""}Approved by ${user.name}.${late ? ` Originally wanted ${h.order.neededBy}.` : ""}` }, now, h.how ?? `Approved by ${user.name} (Money watch)`);
    tellHomeowner(db, org, h.order.jobId, "materials ordered", now);
    Object.assign(h, { status: "approved", decidedAt: now, decidedBy: user.id, orderId: o.id });
    db.moneyChecks.push({ key: `held|${h.id}`, orgId: org.id, verdict: "ok", by: user.id, at: now, note: `Approved → ${o.id}` });
    trim(db, org.id);
    if (placer.id !== user.id) notify(db, org.id, `✓ ${user.name} approved your order for ${h.order.jobRef} — ${o.id} is with ${supplier.short}.`, `/r/orders/${o.id}`, "info", undefined, placer.id);
    return o.id;
  });
}

/** Owner: don't send a held order (the person who asked is told why). */
export async function rejectHeldOrder(holdId: string, reason: string): Promise<Result> {
  if (typeof holdId !== "string" || typeof reason !== "string") return fail("Invalid request.");
  const why = reason.trim().slice(0, 200);
  if (why.length < 3) return fail("Say why, so they know what to do instead.");
  return act((db, { user, org }, now) => {
    ownerOnly(user.role, org.kind);
    const h = db.heldOrders.find((x) => x.id === holdId && x.rooferId === org.id) ?? no("Not found.");
    if (h.status !== "waiting") no("Already decided.");
    Object.assign(h, { status: "rejected", decidedAt: now, decidedBy: user.id, reason: why });
    db.moneyChecks.push({ key: `held|${h.id}`, orgId: org.id, verdict: "ok", by: user.id, at: now, note: `Rejected: ${why}` });
    notify(db, org.id, `✕ ${user.name} didn't send your order for ${h.order.jobRef}: ${why}`, "/r/orders", "warning", undefined, h.by);
    tellHomeowner(db, org, h.order.jobId, "the materials order is on hold — they'll be in touch", now);
  });
}

/** Owner: mark a Money watch finding as checked (it drops off) or to look into (it stays, flagged). Audited. */
export async function checkFinding(key: string, verdict: "ok" | "investigate", note: string): Promise<Result> {
  if (typeof key !== "string" || key.length > 120 || (verdict !== "ok" && verdict !== "investigate") || typeof note !== "string") return fail("Invalid request.");
  if (key.startsWith("held|")) return fail("Approve or reject the order instead.");
  return act((db, { user, org }, now) => {
    ownerOnly(user.role, org.kind);
    db.moneyChecks = db.moneyChecks.filter((c) => !(c.key === key && c.orgId === org.id && c.verdict === "investigate"));
    if (!moneyWatch(db, org, Date.parse(now)).some((f) => f.key === key)) no("That's already been checked.");
    db.moneyChecks.push({ key, orgId: org.id, verdict, by: user.id, at: now, note: note.trim().slice(0, 200) || undefined });
    trim(db, org.id);
  });
}
