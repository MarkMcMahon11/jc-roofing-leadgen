"use server";
// Every write in the app. Each action re-checks who is signed in and what their organisation may touch —
// hidden buttons are a courtesy only.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resetDb, getDb, getDbFor } from "./store";
import { DEMO_COOKIE, isDemoId } from "./demo";
import { dropFiles, prepareSignoff } from "./signoff-store";
import { signoffLine, type SignoffInput } from "./signoff";
import { SESSION_COOKIE, demoMode, signSession, verifySession } from "./session";
import { allocate, canMove, dispatchMovements, lineTotal, roundUpTo, stockRows, STATUS_LABEL } from "./engine";
import type { Db, Order, OrderStatus, Role, Signoff, User } from "./types";

import { act, fail, no, nextId, notify, who, type Result } from "./act";
import { queueMessage, recordJobDelivery } from "./biz/common";
import { placeOrHold } from "./biz/order-create";
export type { Result } from "./act";

function findOrder(db: Db, id: string, orgId: string) {
  const o = db.orders.find((x) => x.id === id);
  if (!o || (o.supplierId !== orgId && o.rooferId !== orgId)) no("Order not found.");
  return o!;
}

const orgName = (db: Db, id: string) => db.orgs.find((o) => o.id === id)?.short ?? id;
const HM = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

/** The signed-in person and their company, for checks made before anything is uploaded. */
async function whoAmI() {
  const db = await getDb();
  const uid = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  const user = db.users.find((u) => u.id === uid);
  const org = user ? db.orgs.find((o) => o.id === user.orgId) : undefined;
  return { db, user, org };
}
const productName = (db: Db, supplierId: string, sku: string) => db.products.find((p) => p.sku === sku && p.supplierId === supplierId)?.name ?? sku;

// ---------- sign in ----------
export async function signInAs(userId: string) {
  if (!demoMode()) redirect("/"); // the role picker only exists in the open demo
  if (typeof userId !== "string") return;
  const db = await getDb();
  const u = db.users.find((x) => x.id === userId);
  if (!u) return;
  const org = db.orgs.find((o) => o.id === u.orgId)!;
  (await cookies()).set(SESSION_COOKIE, await signSession(u.id), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 7 * 86400 });
  redirect(org.kind === "roofer" ? "/r" : org.kind === "supplier" ? "/s" : "/admin");
}

/** Demo: open a company's dashboard as its owner/manager (from the company lists). */
export async function openCompany(orgId: string) {
  if (!demoMode() || typeof orgId !== "string") redirect("/");
  const db = await getDb();
  const org = db.orgs.find((o) => o.id === orgId);
  const role = org?.kind === "supplier" ? "manager" : org?.kind === "roofer" ? "owner" : "platform";
  const u = org && db.users.find((x) => x.orgId === org.id && x.role === role);
  if (!u) redirect("/");
  return signInAs(u.id);
}

const DEMO_COOKIE_OPTS = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/" };

/**
 * Demo: switch this browser between Demo 1 (Healeys, Cairn Campbell and a customer) and Demo 2 (the whole network).
 * `stay`: from a dashboard, keep the same company's side open when it is in the other demo too (Healeys, Cairn Campbell,
 * the system owner); otherwise go to the main page.
 */
export async function switchDemo(demo: string, stay: boolean) {
  if (!demoMode() || !isDemoId(demo)) redirect("/");
  const jar = await cookies();
  jar.set(DEMO_COOKIE, demo, { ...DEMO_COOKIE_OPTS, maxAge: 30 * 86400 });
  if (stay === true) {
    const uid = await verifySession(jar.get(SESSION_COOKIE)?.value);
    const db = await getDbFor(demo);
    const u = uid ? db.users.find((x) => x.id === uid) : undefined;
    const org = u && db.orgs.find((o) => o.id === u.orgId);
    if (org) redirect(org.kind === "roofer" ? "/r" : org.kind === "supplier" ? "/s" : "/admin");
  }
  redirect("/");
}

/**
 * Demo: see the customer's side. This browser becomes the demo's sample homeowner (Demo 1: Cairn Campbell's customer).
 * Only the seeded sample (id "h_1") — never a homeowner who typed in their own details on the open demo.
 */
export async function openCustomer() {
  if (!demoMode()) redirect("/");
  const db = await getDb();
  const h = db.homeowners.find((x) => x.id === "h_1");
  if (!h) redirect("/find");
  (await cookies()).set("rl_home", h.key, { ...DEMO_COOKIE_OPTS, maxAge: 365 * 86400 });
  redirect("/me");
}

/** Demo main page: start the demo you're looking at again from fresh sample data (the other demo is untouched). */
export async function restartDemo(): Promise<Result> {
  if (!demoMode()) return fail("Reset is only available in the demo.");
  await resetDb();
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function signOut() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/");
}

// ---------- orders ----------
const OrderInput = z.object({
  supplierId: z.string().optional(), // which supplier a roofer is ordering from
  jobId: z.string().optional(), // roofer's job this is for
  rooferId: z.string().optional(), // only used when a supplier logs a phone/counter order
  channel: z.enum(["app", "phone", "counter", "email"]).default("app"),
  jobRef: z.string().trim().min(1, "Add a job reference").max(80),
  siteAddress: z.string().trim().max(160).default(""),
  fulfilment: z.enum(["delivery", "collect"]),
  neededBy: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date").refine((d) => {
    const t = Date.parse(`${d}T12:00:00Z`);
    return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === d && t > Date.now() - 2 * 86_400_000 && t < Date.now() + 365 * 86_400_000;
  }, "Pick a real date from today onwards"),
  window: z.enum(["am", "pm", "any"]),
  notes: z.string().trim().max(600).default(""),
  lines: z.array(z.object({ sku: z.string(), qty: z.number().int().positive().max(100000) })).min(1, "Add at least one item").max(60),
});

export async function placeOrder(input: z.input<typeof OrderInput>): Promise<Result> {
  const parsed = OrderInput.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the order");
  const v = parsed.data;
  if (v.fulfilment === "delivery" && !v.siteAddress) return fail("Add the delivery address");
  return act((db, { user, org }, now) => {
    if (org.kind === "platform") no("Sign in as a roofer or the supplier counter to place orders.");
    const supplier = org.kind === "supplier" ? org : db.orgs.find((o) => o.kind === "supplier" && o.id === v.supplierId) ?? no("Choose a supplier.");
    let rooferId = org.id;
    if (org.kind === "supplier") {
      if (!(["manager", "counter"] as Role[]).includes(user.role)) no("Only the counter or manager can log orders.");
      if (!db.orgs.some((o) => o.id === v.rooferId && o.kind === "roofer")) no("Choose the roofing company.");
      rooferId = v.rooferId!;
    }
    const channel = org.kind === "roofer" ? "app" : v.channel === "app" ? "phone" : v.channel;
    return placeOrHold(db, user, org, supplier, { rooferId, jobId: v.jobId, channel, jobRef: v.jobRef, siteAddress: v.siteAddress, fulfilment: v.fulfilment, neededBy: v.neededBy, window: v.window, notes: v.notes, lines: v.lines }, now).id; // big / repeat staff orders wait for the owner
  });
}

const STATUSES: OrderStatus[] = ["submitted", "accepted", "picking", "ready", "dispatched", "delivered", "collected", "cancelled"];
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : undefined);

export async function moveOrder(orderId: string, to: OrderStatus, extraIn: { van?: string; reason?: string } = {}): Promise<Result> {
  if (typeof orderId !== "string" || !STATUSES.includes(to)) return fail("Invalid request.");
  // Delivery needs a name and a photo, so it only goes through deliverWithPhoto.
  if (to === "delivered") return fail("Use the delivery form: the person receiving it signs for it.");
  if (to === "collected") return fail("Use the collection form: the person collecting signs for it.");
  const extra = { van: str(extraIn?.van, 40), reason: str(extraIn?.reason, 200) };
  return act((db, me, now) => applyMove(db, me, orderId, to, extra, now));
}

type Me2 = { user: User; org: Db["orgs"][number] };
function applyMove(db: Db, { user, org }: Me2, orderId: string, to: OrderStatus, extra: { van?: string; podName?: string; reason?: string; podPhoto?: string; roofConfirmed?: boolean; handover?: Signoff }, now: string) {
  {
    const o = findOrder(db, orderId, org.id);
    if (org.kind === "platform") no("The system owner view is read-only.");
    const side = org.kind as "roofer" | "supplier";
    const why = canMove(o, to, side);
    if (why) no(why);
    if (side === "supplier") {
      const allowed: Record<string, Role[]> = {
        accepted: ["manager", "counter"], picking: ["manager", "counter", "yard"], ready: ["manager", "counter", "yard"],
        dispatched: ["manager", "counter", "yard", "driver"], delivered: ["manager", "driver", "counter"], collected: ["manager", "counter", "yard"], cancelled: ["manager", "counter"],
      };
      if (!(extra.roofConfirmed && to === "delivered" && (user.role === "manager" || user.role === "yard")) && !allowed[to]?.includes(user.role)) no("Your role can't do that step.");
    } else if (!(["owner", "office", "crew"] as Role[]).includes(user.role)) no("Not allowed.");
    if (to === "delivered" && !extra.podName?.trim()) no("Enter who received the delivery.");
    if (to === "delivered" && !extra.podPhoto && !extra.roofConfirmed && !extra.handover) no("Get it signed for to mark it delivered."); // or the roofer's own on-site confirmation
    if (to === "collected" && !extra.handover) no("The person collecting signs for it.");
    if (to === "cancelled" && !extra.reason?.trim()) no("Give a reason for cancelling.");

    o.status = to;
    o.updatedAt = now;
    if (extra.van) o.van = extra.van.slice(0, 40);
    // Whoever does the step is on it, unless the manager already named someone
    if (side === "supplier" && to === "picking" && (!o.pickerId || user.role === "yard")) o.pickerId = user.id; // whoever actually picks
    if (side === "supplier" && to === "dispatched" && (user.role === "driver" || (!o.driverId && user.role === "manager"))) o.driverId = user.id; // only real drivers (or the boss doing a run)
    if (to === "delivered" || to === "collected") {
      if (extra.handover) o.handover = extra.handover;
      o.podName = (extra.podName ?? extra.handover?.name ?? "").trim().slice(0, 80);
      o.podPhoto = extra.podPhoto ?? extra.handover?.photo;
      o.podAt = now;
    }
    if (to === "accepted" || to === "picking") for (const l of o.lines) l.received = undefined;
    if (to === "dispatched" || to === "collected") {
      for (const m of dispatchMovements(o)) db.movements.push({ id: nextId(db, "m"), at: now, supplierId: o.supplierId, sku: m.sku, qty: m.qty, kind: "dispatch", ref: o.id, by: user.id });
      // Tell the manager straight away if this took something below its reorder point.
      const rows = stockRows(db, o.supplierId, Date.now());
      for (const m of dispatchMovements(o)) {
        const r = rows.find((x) => x.product.sku === m.sku);
        if (r && r.status !== "ok" && r.suggestQty > 0) notify(db, o.supplierId, `Low stock: ${r.product.name} — ${r.available} available. Suggested reorder ${r.suggestQty}.`, "/s/reorder", "warning", ["manager"]);
      }
    }
    const text =
      to === "dispatched" ? `Out for delivery${o.van ? ` on ${o.van}` : ""}` :
      to === "delivered" ? `Delivered — ${extra.roofConfirmed ? `received by ${o.podName} (confirmed${extra.handover?.sig ? " and signed" : ""} on the roofer's app, signed off by ${user.name})` : extra.handover ? `${signoffLine(extra.handover)}${extra.handover.photo ? " (photo taken)" : ""}` : `received by ${o.podName}${o.podPhoto ? " (photo taken)" : ""}`}` :
      to === "collected" && extra.handover ? `Collected — ${signoffLine(extra.handover)}` :
      to === "cancelled" ? `Cancelled: ${extra.reason!.trim().slice(0, 200)}` :
      to === "ready" ? (o.fulfilment === "collect" ? "Ready for collection" : "Picked and ready to load") : STATUS_LABEL[to];
    o.events.push({ at: now, by: user.id, kind: to, text });
    // Every step also goes on the job's history; the crew hear when it's on the van and when it lands.
    recordJobDelivery(db, o, text, user.id, now, to === "dispatched" || to === "delivered" || to === "cancelled" || (to === "ready" && o.fulfilment === "collect"));
    const other = side === "supplier" ? o.rooferId : o.supplierId;
    const href = side === "supplier" ? `/r/orders/${o.id}` : `/s/orders/${o.id}`;
    const level = to === "cancelled" || to === "delivered" || (to === "ready" && o.fulfilment === "collect") ? "action" : "info";
    notify(db, other, `${o.id} (${o.jobRef}): ${text}`, href, level);
    if (to === "accepted") notify(db, o.supplierId, `${o.id} accepted — add it to the pick list`, `/s/orders/${o.id}`, "action", ["yard"]);
    if (to === "ready" && o.fulfilment === "delivery") notify(db, o.supplierId, `${o.id} is ready to load for ${o.neededBy}`, `/s/orders/${o.id}`, "action", ["driver"]);
  }
}

/** Driver hands over the goods: the person receiving them signs on the driver's phone (or, if nobody's there, a photo of where it was left). */
export async function deliverSigned(orderId: string, input: SignoffInput): Promise<Result> {
  if (typeof orderId !== "string") return fail("Invalid request.");
  const { db, user } = await whoAmI();
  const o = db.orders.find((x) => x.id === orderId);
  if (!user || !o || user.orgId !== o.supplierId || !(["manager", "counter", "driver"] as Role[]).includes(user.role)) return fail("You can't deliver this order.");
  if (o.status !== "dispatched") return fail("This order isn't out for delivery.");
  // Signature and photo are stored first; the record and the move to "delivered" are then saved together in one write.
  const p = await prepareSignoff(orderId, input, { allowUnsigned: true, unsignedNeedsPhoto: true, photo: "optional" });
  if (!p.ok) return fail(p.error);
  const r = await act((db2, me, now) => handOver(db2, me, orderId, "delivered", p.build(me.user.id, now), now));
  if (!r.ok) await dropFiles(p.files);
  return r;
}

/** Counter / yard hand a collection over: the person collecting signs for it at the counter. */
export async function collectSigned(orderId: string, input: SignoffInput): Promise<Result> {
  if (typeof orderId !== "string") return fail("Invalid request.");
  const { db, user } = await whoAmI();
  const o = db.orders.find((x) => x.id === orderId);
  if (!user || !o || user.orgId !== o.supplierId || !(["manager", "counter", "yard"] as Role[]).includes(user.role)) return fail("You can't hand this order over.");
  if (o.fulfilment !== "collect" || o.status !== "ready") return fail("This order isn't waiting for collection.");
  const p = await prepareSignoff(orderId, input, { photo: "optional" });
  if (!p.ok) return fail(p.error);
  const r = await act((db2, me, now) => handOver(db2, me, orderId, "collected", p.build(me.user.id, now), now));
  if (!r.ok) await dropFiles(p.files);
  return r;
}

/** Record a signed hand-over and tell the network: the roofer and crew (via the move), the supplier's manager, the homeowner. */
function handOver(db: Db, me: Me2, orderId: string, to: "delivered" | "collected", h: Signoff, now: string) {
  applyMove(db, me, orderId, to, { podName: h.name, podPhoto: h.photo, handover: h }, now);
  const o = findOrder(db, orderId, me.org.id);
  const roofer = orgName(db, o.rooferId);
  notify(db, o.supplierId, `✍️ ${o.id} ${to === "delivered" ? `delivered to ${roofer}` : `collected by ${roofer}`} — ${signoffLine(h)}`, `/s/records/${to === "delivered" ? "delivery" : "collection"}/${o.id}`, h.allGood ? "info" : "warning", ["manager"]);
  if (!h.allGood && !o.issue?.open) {
    o.issue = { open: true, text: h.note ?? "Problem reported on hand-over", at: now };
    o.events.push({ at: now, by: me.user.id, kind: "issue", text: `Problem reported on hand-over: ${o.issue.text}` });
    notify(db, o.supplierId, `Problem on ${o.id} (${roofer}): ${o.issue.text}`, `/s/orders/${o.id}`, "warning", ["counter"]);
  }
  if (to === "delivered") tellHomeowner(db, o, now);
}

/** The homeowner hears their materials have landed on site (staff names stay private). */
function tellHomeowner(db: Db, o: Order, now: string) {
  const job = o.jobId ? db.jobs.find((j) => j.id === o.jobId && j.rooferId === o.rooferId) : undefined;
  const c = job ? db.customers.find((x) => x.id === job.customerId) : undefined;
  if (!job || !c) return;
  const first = c.name.trim().split(/\s+/)[0] || "there";
  const body = `Hi ${first}, the materials for your roof (${job.title}) arrived from ${orgName(db, o.supplierId)} at ${HM(now)} and were signed for on site. – ${orgName(db, o.rooferId)}`;
  if (c.phone.trim()) queueMessage(db, { orgId: o.rooferId, channel: "sms", to: c.phone, toName: c.name, body, reason: "materials delivered", ref: o.id }, now);
  else if (c.email.trim()) queueMessage(db, { orgId: o.rooferId, channel: "email", to: c.email, toName: c.name, subject: "Your roofing materials have arrived", body, reason: "materials delivered", ref: o.id }, now);
}

export async function pickLine(orderId: string, idx: number, picked: number, shortReason = ""): Promise<Result> {
  if (!Number.isInteger(picked) || picked < 0 || picked > 100000) return fail("Enter a whole number.");
  return act((db, { user, org }, now) => {
    supplierOnly(org, user, ["manager", "counter", "yard"]);
    const o = findOrder(db, orderId, org.id);
    if (o.status !== "picking") no("Start picking first.");
    const l = (Number.isInteger(idx) ? o.lines[idx] : undefined) ?? no("Line not found.");
    if (picked > l.qty) no("You can't pick more than was ordered.");
    if (picked < l.qty && !shortReason.trim() && l.sub?.status !== "approved") no("Say why this line is short.");
    l.picked = picked;
    l.pickedBy = user.id;
    l.shortReason = picked < l.qty ? shortReason.trim().slice(0, 200) : undefined;
    o.updatedAt = now;
    if (picked < l.qty) {
      const name = productName(db, o.supplierId, l.sku);
      o.events.push({ at: now, by: user.id, kind: "short", text: `Short: ${name} ${picked}/${l.qty} — ${l.shortReason ?? "substitute agreed"}` });
      notify(db, o.rooferId, `${o.id}: only ${picked} of ${l.qty} ${name} available — ${l.shortReason ?? ""}`, `/r/orders/${o.id}`, "warning");
    }
  });
}

export async function proposeSub(orderId: string, idx: number, sku: string, qty: number, note: string): Promise<Result> {
  if (!Number.isInteger(qty) || qty <= 0 || qty > 100000) return fail("Enter a quantity.");
  return act((db, { user, org }, now) => {
    supplierOnly(org, user, ["manager", "counter", "yard"]);
    const o = findOrder(db, orderId, org.id);
    if (!["accepted", "picking"].includes(o.status)) no("Too late to change this order.");
    const l = (Number.isInteger(idx) ? o.lines[idx] : undefined) ?? no("Line not found.");
    if (qty > Math.max(l.qty * 2, 10)) no("That's far more than was ordered.");
    if (typeof note !== "string") no("Invalid note.");
    if (!db.products.some((p) => p.sku === sku && p.supplierId === o.supplierId && p.active)) no("Unknown product.");
    l.sub = { sku, qty, status: "proposed", note: note.trim().slice(0, 200) };
    o.updatedAt = now;
    const text = `Substitute offered: ${qty} × ${productName(db, o.supplierId, sku)} instead of ${productName(db, o.supplierId, l.sku)}`;
    o.events.push({ at: now, by: user.id, kind: "sub", text });
    notify(db, o.rooferId, `${o.id}: ${text}. Approve or decline.`, `/r/orders/${o.id}`, "action");
  });
}

export async function decideSub(orderId: string, idx: number, approve: boolean): Promise<Result> {
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer") no("Only the roofer can approve a substitute.");
    const o = findOrder(db, orderId, org.id);
    if (!["accepted", "picking"].includes(o.status)) no("Too late to change this order.");
    const l = Number.isInteger(idx) ? o.lines[idx] : undefined;
    if (!l?.sub || l.sub.status !== "proposed") no("Nothing to decide.");
    l!.sub!.status = approve ? "approved" : "declined";
    o.updatedAt = now;
    const text = `${approve ? "Approved" : "Declined"} substitute ${productName(db, o.supplierId, l!.sub!.sku)}`;
    o.events.push({ at: now, by: user.id, kind: "sub-decision", text });
    notify(db, o.supplierId, `${o.id}: ${orgName(db, o.rooferId)} ${text.toLowerCase()}`, `/s/orders/${o.id}`, "action", ["manager", "counter", "yard"]);
  });
}

export async function confirmReceipt(orderId: string, allGood: boolean, note: string, received: number[] = []): Promise<Result> {
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer") no("Only the roofer confirms receipt.");
    const o = findOrder(db, orderId, org.id);
    if (o.status !== "delivered" && o.status !== "collected") no("Not delivered yet.");
    if (o.receipt) no("Already checked in. Send a message if something else is wrong.");
    if (typeof note !== "string" || !Array.isArray(received)) no("Invalid request.");
    if (!allGood && !note.trim()) no("Say what's wrong.");
    o.lines.forEach((l, i) => (l.received = Number.isInteger(received[i]) && received[i] >= 0 && received[i] <= 1e6 ? received[i] : lineTotal(l)));
    o.receipt = { at: now, by: user.id, allGood, note: note.trim().slice(0, 400) || undefined };
    o.updatedAt = now;
    if (allGood) {
      o.events.push({ at: now, by: user.id, kind: "received", text: "Checked in on site — all correct" });
      recordJobDelivery(db, o, "checked in on site — all correct", user.id, now, false);
    } else {
      o.issue = { open: true, text: note.trim().slice(0, 400), at: now };
      recordJobDelivery(db, o, `problem reported on arrival — ${o.issue.text}`, user.id, now, false);
      o.events.push({ at: now, by: user.id, kind: "issue", text: `Problem reported: ${o.issue.text}` });
      notify(db, o.supplierId, `Problem on ${o.id} (${orgName(db, o.rooferId)}): ${o.issue.text}`, `/s/orders/${o.id}`, "warning", ["manager", "counter"]);
    }
  });
}

export async function resolveIssue(orderId: string, resolution: string): Promise<Result> {
  if (typeof orderId !== "string" || typeof resolution !== "string") return fail("Invalid request.");
  if (!resolution.trim()) return fail("Say how it was resolved.");
  return act((db, { user, org }, now) => {
    supplierOnly(org, user, ["manager", "counter"]);
    const o = findOrder(db, orderId, org.id);
    if (!o.issue?.open) no("No open problem.");
    o.issue = { ...o.issue!, open: false, resolvedAt: now, resolution: resolution.trim().slice(0, 300) };
    o.events.push({ at: now, by: user.id, kind: "resolved", text: `Problem resolved: ${o.issue.resolution}` });
    o.updatedAt = now;
    notify(db, o.rooferId, `${o.id}: ${o.issue.resolution}`, `/r/orders/${o.id}`, "info");
  });
}

export async function addMessage(orderId: string, text: string): Promise<Result> {
  if (typeof orderId !== "string" || typeof text !== "string") return fail("Invalid request.");
  const t = text.trim();
  if (!t) return fail("Type a message.");
  return act((db, { user, org }, now) => {
    const o = findOrder(db, orderId, org.id);
    o.events.push({ at: now, by: user.id, kind: "message", text: t.slice(0, 600) });
    o.updatedAt = now;
    const other = org.kind === "supplier" ? o.rooferId : o.supplierId;
    notify(db, other, `${o.id} message from ${user.name}: ${t.slice(0, 80)}`, org.kind === "supplier" ? `/r/orders/${o.id}` : `/s/orders/${o.id}`, "action");
  });
}

/** A roofer marks / unmarks a supplier as trusted (they hold an account there). */
export async function toggleTrusted(supplierId: string): Promise<Result> {
  if (typeof supplierId !== "string") return fail("Invalid request.");
  return act((db, { user, org }) => {
    if (org.kind !== "roofer" || !(["owner", "office"] as Role[]).includes(user.role)) no("Only the owner or office can choose trusted suppliers.");
    if (!db.orgs.some((o) => o.id === supplierId && o.kind === "supplier")) no("Unknown supplier.");
    const me = db.orgs.find((o) => o.id === org.id)!;
    const set = new Set(me.trusted ?? []);
    if (set.has(supplierId)) set.delete(supplierId); else set.add(supplierId);
    me.trusted = [...set];
  });
}

// ---------- stock ----------
const supplierOnly = (org: { kind: string }, user: User, roles: Role[]) => {
  if (org.kind !== "supplier") no("Supplier only.");
  if (!roles.includes(user.role)) no("Your role can't do that.");
};

export async function adjustStock(sku: string, kind: "count" | "adjust" | "return", qty: number, note: string): Promise<Result> {
  if (!["count", "adjust", "return"].includes(kind) || typeof sku !== "string") return fail("Invalid request.");
  if (typeof note !== "string") note = "";
  if (!Number.isInteger(qty) || Math.abs(qty) > 1_000_000) return fail("Enter a whole number.");
  if (kind === "count" && qty < 0) return fail("A count can't be negative.");
  if (kind !== "count" && qty === 0) return fail("Enter a quantity.");
  if (kind === "adjust" && !note.trim()) return fail("Say why (damaged, found, etc.).");
  return act((db, { user, org }, now) => {
    supplierOnly(org, user, kind === "adjust" ? ["manager"] : ["manager", "counter", "yard"]);
    if (!db.products.some((p) => p.sku === sku && p.supplierId === org.id)) no("Unknown product.");
    let change = qty;
    if (kind === "count") {
      const onHand = db.movements.filter((m) => m.supplierId === org.id && m.sku === sku).reduce((s, m) => s + m.qty, 0);
      change = qty - onHand;
      if (change === 0) {
        db.movements.push({ id: nextId(db, "m"), at: now, supplierId: org.id, sku, qty: 0, kind: "count", by: user.id, note: `Counted ${qty} — matches` });
        return;
      }
    }
    if (kind === "return" && change < 0) no("A return adds stock back.");
    if (kind === "count" && user.role !== "manager") {
      const before = qty - change;
      if (Math.abs(change) > Math.max(20, before * 0.1)) {
        const name = db.products.find((p) => p.sku === sku && p.supplierId === org.id)?.name ?? sku;
        notify(db, org.id, `Check this count: ${user.name} counted ${qty} ${name} (system had ${before}, change ${change > 0 ? "+" : ""}${change})`, `/s/stock/${sku}`, "warning", ["manager"]);
      }
    }
    db.movements.push({ id: nextId(db, "m"), at: now, supplierId: org.id, sku, qty: change, kind, by: user.id, note: (kind === "count" ? `Counted ${qty}. ` : "") + note.trim().slice(0, 200) });
  });
}

export async function updateProduct(sku: string, v: { minLevel: number; leadDays: number; location: string; price: number; restockPack: number }): Promise<Result> {
  if (![v.minLevel, v.leadDays, v.restockPack].every((n) => Number.isInteger(n) && n >= 0 && n < 1e6) || v.restockPack < 1) return fail("Use whole numbers (pack ≥ 1).");
  if (!(v.price >= 0 && v.price < 1e6)) return fail("Check the price.");
  if (typeof v.location !== "string") return fail("Check the bay.");
  return act((db, { user, org }) => {
    supplierOnly(org, user, ["manager"]);
    const p = db.products.find((x) => x.sku === sku && x.supplierId === org.id) ?? no("Unknown product.");
    Object.assign(p, { minLevel: v.minLevel, leadDays: v.leadDays, location: v.location.trim().slice(0, 40), price: Math.round(v.price * 100) / 100, restockPack: v.restockPack });
  });
}

/** Turn ticked recommendations into draft purchase orders, one per manufacturer. */
export async function createPurchaseOrders(lines: { sku: string; qty: number }[]): Promise<Result> {
  if (!Array.isArray(lines)) return fail("Invalid request.");
  const clean = lines.filter((l) => Number.isInteger(l.qty) && l.qty > 0 && l.qty < 1e6);
  if (!clean.length) return fail("Tick at least one item.");
  return act((db, { user, org }, now) => {
    supplierOnly(org, user, ["manager"]);
    const byVendor = new Map<string, { sku: string; qty: number }[]>();
    for (const l of clean) {
      const p = db.products.find((x) => x.sku === l.sku && x.supplierId === org.id) ?? no("Unknown product.");
      const arr = byVendor.get(p.vendor) ?? [];
      arr.push({ sku: p.sku, qty: roundUpTo(l.qty, p.restockPack) });
      byVendor.set(p.vendor, arr);
    }
    for (const [vendor, ls] of byVendor) {
      const lead = Math.max(...ls.map((l) => db.products.find((p) => p.sku === l.sku && p.supplierId === org.id)!.leadDays));
      db.purchaseOrders.push({ id: `PO-${++db.counters.po}`, supplierId: org.id, vendor, lines: ls, status: "draft", createdAt: now, expectedAt: new Date(Date.now() + lead * 86_400_000).toISOString().slice(0, 10), by: user.id });
    }
    return "po";
  });
}

/** "Approve & order": save any edited quantities and send the purchase order. Lines set to 0 are removed. */
export async function approvePo(poId: string, qtys: number[]): Promise<Result> {
  if (typeof poId !== "string" || !Array.isArray(qtys)) return fail("Invalid request.");
  if (!qtys.every((q) => Number.isInteger(q) && q >= 0 && q < 1e6)) return fail("Use whole numbers.");
  return act((db, { user, org }, now) => {
    supplierOnly(org, user, ["manager"]);
    const po = db.purchaseOrders.find((p) => p.id === poId && p.supplierId === org.id) ?? no("Not found.");
    if (po.status !== "draft") no("This purchase order has already been sent.");
    if (qtys.length !== po.lines.length) no("The order changed. Reload and try again.");
    po.lines = po.lines.map((l, i) => ({ ...l, qty: qtys[i] })).filter((l) => l.qty > 0);
    if (!po.lines.length) no("Nothing left to order — cancel it instead.");
    po.status = "sent";
    po.createdAt = po.auto ? po.createdAt : now;
    po.by = user.id;
  });
}

export async function setPoStatus(poId: string, status: "sent" | "cancelled"): Promise<Result> {
  if (status !== "sent" && status !== "cancelled") return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    supplierOnly(org, user, ["manager"]);
    const po = db.purchaseOrders.find((p) => p.id === poId && p.supplierId === org.id) ?? no("Not found.");
    if (po.status !== "draft" && !(po.status === "sent" && status === "cancelled")) no("This purchase order can't change now.");
    if (po.status === "sent" && status === "cancelled") {
      // Roofers who were waiting on this delivery hear about it
      const { poAlloc } = allocate(db, org.id);
      const told = new Set<string>();
      for (const l of po.lines) for (const a of poAlloc.get(`${po.id}|${l.sku}`) ?? []) {
        if (told.has(a.orderId)) continue;
        told.add(a.orderId);
        const o = db.orders.find((x) => x.id === a.orderId);
        if (o) o.events.push({ at: now, by: user.id, kind: "note", text: `The manufacturer delivery this order was waiting on (${po.id}, ${po.vendor}) was cancelled — ${org.short} is sorting another supply` });
        notify(db, a.rooferId, `${a.orderId}: the ${po.vendor} delivery your stock was coming on was cancelled — ${org.short} is sorting another supply. We'll update you.`, `/r/orders/${a.orderId}`, "warning");
      }
      notify(db, org.id, `${po.id} from ${po.vendor} cancelled${told.size ? ` — ${told.size} roofer order(s) were waiting on it and have been told` : ""}`, "/s/reorder", "warning", ["manager"]);
    }
    po.status = status;
  });
}

/** Lorry from the manufacturer booked in at the yard: counts per line, and the person receiving it signs for it. */
export async function receivePo(poId: string, qtys: number[], input: SignoffInput): Promise<Result> {
  if (typeof poId !== "string") return fail("Invalid request.");
  const pre = await whoAmI();
  const po0 = pre.db.purchaseOrders.find((p) => p.id === poId);
  if (!pre.user || pre.org?.kind !== "supplier" || !(["manager", "counter", "yard"] as Role[]).includes(pre.user.role) || po0?.supplierId !== pre.org.id) return fail("Not found.");
  if (po0.status !== "sent") return fail("Only a sent purchase order can be received.");
  const p = await prepareSignoff(poId, input, { photo: "optional" });
  if (!p.ok) return fail(p.error);
  const r = await act((db, { user, org }, now) => {
    supplierOnly(org, user, ["manager", "counter", "yard"]);
    const po = db.purchaseOrders.find((p) => p.id === poId && p.supplierId === org.id) ?? no("Not found.");
    if (po.status !== "sent") no("Only a sent purchase order can be received.");
    if (!Array.isArray(qtys) || qtys.length !== po.lines.length) no("The order changed. Reload and try again.");
    const waitingOn = allocate(db, org.id).poAlloc; // which roofer orders were waiting on this delivery
    po.lines.forEach((l, i) => {
      const q = qtys[i];
      if (!Number.isInteger(q) || q < 0 || q > 1e6) no("Enter whole numbers.");
      l.received = q;
      if (q > 0) db.movements.push({ id: nextId(db, "m"), at: now, supplierId: org.id, sku: l.sku, qty: q, kind: "receive", ref: po.id, by: user.id, note: q < l.qty ? `Short delivery: ${q} of ${l.qty}` : undefined });
    });
    po.status = "received";
    po.receivedAt = now;
    const h = p.build(user.id, now);
    po.handover = h;
    notify(db, org.id, `✍️ ${po.id} from ${po.vendor} booked in — ${signoffLine(h)}${h.from ? `, delivered by ${h.from}` : ""}`, `/s/records/goods_in/${po.id}`, h.allGood ? "info" : "warning", ["manager"]);
    // Tell every roofer whose order was waiting on this delivery, and the yard, that it's here.
    const ready = new Map<string, { rooferId: string; items: string[] }>();
    for (const l of po.lines) {
      if (!(l.received ?? 0)) continue;
      for (const a of waitingOn.get(`${po.id}|${l.sku}`) ?? []) {
        const r = ready.get(a.orderId) ?? { rooferId: a.rooferId, items: [] };
        r.items.push(db.products.find((p) => p.sku === l.sku && p.supplierId === org.id)?.name ?? l.sku);
        ready.set(a.orderId, r);
      }
    }
    for (const [orderId, r] of ready) {
      const o = db.orders.find((x) => x.id === orderId);
      if (!o) continue;
      o.events.push({ at: now, by: user.id, kind: "stock-arrived", text: `Stock arrived for this order: ${r.items.join(", ")}` });
      notify(db, r.rooferId, `${orderId} (${o.jobRef}): ${r.items.join(", ")} arrived at ${org.short} — reserved for you and ready to send`, `/r/orders/${orderId}`, "info");
      notify(db, org.id, `${orderId}: waiting stock arrived on ${po.id} — ready to pick`, `/s/orders/${orderId}`, "action", ["counter", "yard"]);
    }
    const short = po.lines.filter((l) => (l.received ?? 0) < l.qty);
    if (short.length) notify(db, org.id, `${po.id} from ${po.vendor} arrived short on ${short.length} line(s)`, "/s/reorder", "warning", ["manager"]);
  });
  if (!r.ok) await dropFiles(p.files);
  return r;
}

// ---------- notifications / demo ----------
export async function markAllRead(): Promise<Result> {
  return act((db, { user, org }) => {
    for (const n of db.notifications) if (n.orgId === org.id && !n.readBy.includes(user.id)) n.readBy.push(user.id);
  });
}

export async function resetDemo(): Promise<Result> {
  const db = await getDb();
  const { user } = await who(db).catch(() => ({ user: null }));
  if (!demoMode()) return fail("Reset is only available in the demo.");
  if (!user || user.role !== "platform") return fail("Only the system owner can reset the demo.");
  await resetDb();
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Driver's phone shares its position while out for delivery: stored on every order they took out that isn't delivered yet. */
export async function shareLocation(lat: number, lng: number): Promise<Result> {
  if (![lat, lng].every((n) => typeof n === "number" && Number.isFinite(n)) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return fail("Bad position.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "supplier" || !(["driver", "manager"] as Role[]).includes(user.role)) no("Only drivers share their location.");
    const mine = db.orders.filter((o) => o.supplierId === org.id && o.status === "dispatched" && [...o.events].reverse().find((e) => e.kind === "dispatched")?.by === user.id);
    for (const o of mine) o.track = { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5, at: now, by: user.id };
    return String(mine.length);
  });
}

/**
 * Supplier manager / counter: name who picks an order or who drives it ("" = nobody yet). The person named gets the
 * order's tasks and reminders; the manager keeps the overview on "Team today".
 */
export async function assignOrderStaff(orderId: string, kind: "picker" | "driver", userId: string): Promise<Result> {
  if (typeof orderId !== "string" || (kind !== "picker" && kind !== "driver") || typeof userId !== "string") return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "supplier" || (user.role !== "manager" && user.role !== "counter")) no("Only the manager or counter can assign staff.");
    const o = findOrder(db, orderId, org.id);
    if (["delivered", "collected", "cancelled"].includes(o.status)) no("This order is finished.");
    const who = userId ? db.users.find((u) => u.id === userId && u.orgId === org.id) ?? no("That person isn't on your team.") : undefined;
    if (who && kind === "picker" && !["yard", "manager", "counter"].includes(who.role)) no("Pick a yard picker (or manager / counter).");
    if (who && kind === "driver" && !["driver", "manager"].includes(who.role)) no("Pick a driver.");
    if (kind === "picker") o.pickerId = who?.id; else o.driverId = who?.id;
    o.events.push({ at: now, by: user.id, kind: "assigned", text: who ? `${kind === "picker" ? "Picking" : "Driving"}: ${who.name} (assigned by ${user.name})` : `${kind === "picker" ? "Picker" : "Driver"} unassigned by ${user.name}` });
    if (who && who.id !== user.id) notify(db, org.id, `${user.name} assigned you to ${kind === "picker" ? "pick" : "deliver"} ${o.id}`, `/s/orders/${o.id}`, "action", undefined, who.id); // just to them
  });
}

/**
 * Roofer (anyone on the account — usually the crew on site): "We've received it" while the van is out. The supplier's
 * whole team is told who took it, and the yard / manager sign it off as delivered.
 */
export async function receiveOnSite(orderId: string, input: SignoffInput): Promise<Result> {
  if (typeof orderId !== "string") return fail("Invalid request.");
  const pre = await whoAmI();
  const o0 = pre.db.orders.find((x) => x.id === orderId);
  if (!pre.user || pre.org?.kind !== "roofer" || o0?.rooferId !== pre.org.id) return fail("Only the roofer confirms they received it.");
  if (o0.status !== "dispatched") return fail(o0.status === "delivered" ? "Already marked delivered." : "This order isn't on the van yet.");
  if (o0.roofReceived) return fail("Already confirmed — the supplier is signing it off.");
  const p = await prepareSignoff(`${orderId}-site`, input, { photo: "none" });
  if (!p.ok) return fail(p.error);
  const r = await act((db, { user, org }, now) => {
    if (org.kind !== "roofer") no("Only the roofer confirms they received it.");
    const o = findOrder(db, orderId, org.id);
    if (o.status !== "dispatched") no(o.status === "delivered" ? "Already marked delivered." : "This order isn't on the van yet.");
    if (o.roofReceived) no("Already confirmed — the supplier is signing it off.");
    const h = p.build(user.id, now);
    o.roofReceived = { at: now, by: user.id, name: h.name, role: h.role, allGood: h.allGood, note: h.note, sig: h.sig };
    o.updatedAt = now;
    const who = h.name;
    o.events.push({ at: now, by: user.id, kind: "received_on_site", text: `Received on site and signed for by ${who}${h.role ? ` (${h.role})` : ""} at ${HM(now)}${h.allGood ? " — all there" : ` — problem: ${(h.note ?? "").slice(0, 200)}`}` });
    recordJobDelivery(db, o, `received on site and signed for by ${who}${h.allGood ? "" : " (problem reported)"}`, user.id, now, false);
    notify(db, o.supplierId, `📦 ${orgName(db, o.rooferId)} — ${who} received ${o.id} on site and signed for it at ${HM(now)}${h.allGood ? "" : " (says something's wrong)"}. Yard / manager: approve it as delivered.`, `/s/orders/${o.id}`, h.allGood ? "action" : "warning");
  });
  if (!r.ok) await dropFiles(p.files);
  return r;
}

/** Supplier yard picker / manager: sign off the roofer's on-site confirmation — the order becomes delivered and checked in. */
export async function approveRoofReceipt(orderId: string): Promise<Result> {
  if (typeof orderId !== "string") return fail("Invalid request.");
  return act((db, me, now) => {
    const { user, org } = me;
    if (org.kind !== "supplier" || (user.role !== "manager" && user.role !== "yard")) no("The yard or manager signs this off.");
    const o = findOrder(db, orderId, org.id);
    const r = o.roofReceived ?? no("The roofer hasn't confirmed they received it.");
    if (o.status !== "dispatched") no("Already signed off.");
    applyMove(db, me, orderId, "delivered", { podName: r.name, roofConfirmed: true, handover: r.sig ? { name: r.name, role: r.role, at: r.at, by: r.by, allGood: r.allGood, note: r.note, sig: r.sig } : undefined }, now);
    tellHomeowner(db, o, now);
    // Their confirmation is the check-in too, so nobody has to do it twice
    o.lines.forEach((l) => (l.received = lineTotal(l)));
    o.receipt = { at: r.at, by: r.by, allGood: r.allGood, note: r.note };
    if (!r.allGood) {
      o.issue = { open: true, text: r.note ?? "Problem reported on arrival", at: r.at };
      notify(db, o.supplierId, `Problem on ${o.id} (${orgName(db, o.rooferId)}): ${o.issue.text}`, `/s/orders/${o.id}`, "warning", ["manager", "counter"]);
    }
  });
}
