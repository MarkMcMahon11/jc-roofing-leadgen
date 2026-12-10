"use server";
// Orders to merchants who aren't on the network yet: sent as a private link by text / email, answered with one tap.
import { randomBytes } from "crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { act, fail, no, nextId, notify, UserError, type Result } from "../act";
import { mutateDb } from "../store";
import { deliverSoon } from "../deliver";
import { canManage, queueMessage, recordJobDelivery } from "./common";
import { channelsFor, MAX_RESENDS, nextOutsideRef, orderMessages } from "./outside";
import { ymd } from "../format";
import type { Db, Org, OutsideOrder, OutsideSupplier, User } from "../types";

const Id = z.string().min(1).max(60);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const Text = (max: number) => z.string().trim().max(max);
const DAY = 86_400_000;

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? "http" : "https");
  return (process.env.PUBLIC_SITE_URL ?? process.env.APP_URL)?.replace(/\/+$/, "") || `${proto}://${host}`;
}
const mustManage = (user: User, org: Org) => { if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can order from other suppliers."); };
const supplierOf = (db: Db, org: Org, id: string) => db.outsideSuppliers.find((s) => s.id === id && s.rooferId === org.id) ?? no("Supplier not found.");
const orderOf = (db: Db, org: Org, id: string) => db.outsideOrders.find((o) => o.id === id && o.rooferId === org.id) ?? no("Order not found.");

/** Queue the text and/or email with the supplier's private link. */
function send(db: Db, o: OutsideOrder, s: OutsideSupplier, org: Org, base: string, now: string, again: boolean) {
  const m = orderMessages(o, s, org, `${base}/supply/${o.token}`, again);
  const ch = channelsFor(s);
  if (ch.sms) queueMessage(db, { orgId: org.id, channel: "sms", to: s.phone!, toName: s.name, body: m.sms, reason: again ? "supplier order reminder" : "supplier order", ref: o.ref }, now);
  if (ch.email) queueMessage(db, { orgId: org.id, channel: "email", to: s.email!, toName: s.name, subject: m.emailSubject, body: m.emailBody, reason: again ? "supplier order reminder" : "supplier order", ref: o.ref }, now);
  o.sends.push(now);
}

const SupplierIn = z.object({
  id: Id.optional(), name: Text(80).min(2, "Supplier's name"), contact: Text(60).optional(),
  email: z.string().trim().max(120).email("Check the email address").optional().or(z.literal("")),
  phone: Text(30).optional(), account: Text(40).optional(),
});
export async function saveOutsideSupplier(input: z.input<typeof SupplierIn>): Promise<Result> {
  const p = SupplierIn.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the supplier's details.");
  const v = p.data;
  return act((db, { user, org }, now) => {
    mustManage(user, org);
    const ch = channelsFor({ phone: v.phone, email: v.email || undefined });
    if (!ch.sms && !ch.email) no("Add a mobile number or an email address so the order can reach them.");
    if (db.orgs.some((o) => o.kind === "supplier" && o.name.toLowerCase() === v.name.toLowerCase())) no(`${v.name} is on the network already — order from them in New order.`);
    const fields = { name: v.name, contact: v.contact || undefined, email: v.email || undefined, phone: v.phone || undefined, account: v.account || undefined };
    if (v.id) { Object.assign(supplierOf(db, org, v.id), fields); return v.id; }
    if (db.outsideSuppliers.some((s) => s.rooferId === org.id && s.active && s.name.toLowerCase() === v.name.toLowerCase())) no(`${v.name} is already on your list.`);
    const id = nextId(db, "os");
    db.outsideSuppliers.push({ id, rooferId: org.id, active: true, createdAt: now, ...fields });
    return id;
  });
}

const OrderIn = z.object({
  supplierId: Id, jobId: Id.optional().or(z.literal("")),
  siteName: Text(80).min(2, "Site name (what the driver looks for)"), address: Text(200).min(5, "Delivery address"),
  items: z.array(z.object({ description: Text(120).min(2, "What's needed"), qty: z.number({ message: "Quantity" }).positive("Quantity").max(100_000), unit: Text(20).min(1, "Unit") })).min(1, "Add at least one item").max(40),
  deliverBy: Day, window: z.enum(["am", "pm", "any"]),
  contactName: Text(60).optional(), contactPhone: Text(30).optional(), notes: Text(600).optional(),
});
export async function sendOutsideOrder(input: z.input<typeof OrderIn>): Promise<Result> {
  const p = OrderIn.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the order.");
  const v = p.data;
  const base = await origin();
  return act((db, { user, org }, now) => {
    mustManage(user, org);
    const s = supplierOf(db, org, v.supplierId);
    if (!s.active) no("That supplier is switched off.");
    const today = ymd(Date.parse(now));
    if (v.deliverBy < today) no("The delivery date has passed.");
    if (v.deliverBy > ymd(Date.parse(now) + 180 * DAY)) no("Pick a delivery date within 6 months.");
    const job = v.jobId ? db.jobs.find((j) => j.id === v.jobId && j.rooferId === org.id) ?? no("Job not found.") : undefined;
    // A double tap on "Send" mustn't send the same order twice
    const same = db.outsideOrders.find((o) => o.rooferId === org.id && o.supplierId === s.id && o.address === v.address && o.deliverBy === v.deliverBy && JSON.stringify(o.items) === JSON.stringify(v.items) && Date.parse(now) - Date.parse(o.createdAt) < 10 * 60_000);
    if (same) return same.id;
    const o: OutsideOrder = {
      id: nextId(db, "oo"), ref: nextOutsideRef(db, org), rooferId: org.id, supplierId: s.id, token: randomBytes(18).toString("base64url"),
      jobId: job?.id, siteName: v.siteName, address: v.address, items: v.items, deliverBy: v.deliverBy, window: v.window,
      contactName: v.contactName || undefined, contactPhone: v.contactPhone || undefined, notes: v.notes || undefined,
      status: "sent", sends: [], log: [{ at: now, text: `Sent to ${s.name} by ${user.name}` }], createdAt: now, by: user.name,
    };
    db.outsideOrders.push(o);
    send(db, o, s, org, base, now, false);
    recordJobDelivery(db, { id: o.ref, jobId: o.jobId, rooferId: org.id }, `ordered from ${s.name} (not on the network), needed ${o.deliverBy}`, user.name, now, false);
    return o.id;
  });
}

export async function remindOutsideSupplier(id: string): Promise<Result> {
  if (!Id.safeParse(id).success) return fail("Invalid request.");
  const base = await origin();
  return act((db, { user, org }, now) => {
    mustManage(user, org);
    const o = orderOf(db, org, id);
    if (o.status !== "sent" && o.status !== "confirmed") no("This order is closed.");
    if (o.sends.length > MAX_RESENDS) no("Reminded enough times — give them a call.");
    if (Date.parse(now) - Date.parse(o.sends[o.sends.length - 1] ?? o.createdAt) < 60 * 60_000) no("Sent less than an hour ago. Give them a little time.");
    send(db, o, supplierOf(db, org, o.supplierId), org, base, now, true);
    o.log.push({ at: now, text: `Reminder sent by ${user.name}` });
  });
}

export async function setOutsideOrderStatus(id: string, status: "delivered" | "cancelled"): Promise<Result> {
  if (!Id.safeParse(id).success || (status !== "delivered" && status !== "cancelled")) return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer") no("Not allowed.");
    // Crew on site can say it's arrived; only the owner / office can cancel
    if (status === "cancelled" && !canManage(user.role)) no("Ask the office to cancel it.");
    const o = orderOf(db, org, id);
    if (o.status === "delivered" || o.status === "cancelled") no("This order is closed already.");
    const s = supplierOf(db, org, o.supplierId);
    o.status = status;
    o.log.push({ at: now, text: `${status === "delivered" ? "Marked delivered" : "Cancelled"} by ${user.name}` });
    if (status === "cancelled") {
      const msg = `${org.short}: please cancel order ${o.ref} (${o.siteName}, due ${o.deliverBy}). Sorry for any bother.`;
      const ch = channelsFor(s);
      if (ch.sms) queueMessage(db, { orgId: org.id, channel: "sms", to: s.phone!, toName: s.name, body: msg, reason: "supplier order cancelled", ref: o.ref }, now);
      else if (ch.email) queueMessage(db, { orgId: org.id, channel: "email", to: s.email!, toName: s.name, subject: `Cancelled: order ${o.ref}`, body: msg, reason: "supplier order cancelled", ref: o.ref }, now);
    }
    recordJobDelivery(db, { id: o.ref, jobId: o.jobId, rooferId: org.id }, status === "delivered" ? `delivered by ${s.name}` : "cancelled", user.name, now, false);
  });
}

// ---- Public: the supplier answers from the link (no login: the long random link is the key) ----
const Reply = z.object({ action: z.enum(["confirm", "decline"]), date: Day.optional(), note: Text(300).optional() });
export async function supplierReply(token: string, input: z.input<typeof Reply>): Promise<Result> {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{20,40}$/.test(token)) return fail("This link isn't valid.");
  const p = Reply.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check your answer.");
  const v = p.data;
  try {
    await mutateDb((db) => {
      const o = db.outsideOrders.find((x) => x.token === token) ?? no("This link isn't valid.");
      if (o.status !== "sent" && o.status !== "confirmed") no("This order is closed — thank you.");
      const nowMs = Date.now();
      const now = new Date(nowMs).toISOString();
      if (o.log.filter((l) => l.text.startsWith("Supplier")).length >= 10) no("This order has been changed too many times — please phone us.");
      if (v.action === "confirm") {
        if (!v.date) no("Pick the delivery date.");
        if (v.date! < ymd(nowMs)) no("That date has passed.");
        if (v.date! > ymd(nowMs + 120 * DAY)) no("Pick a date in the next few months.");
      } else if (!v.note) no("Tell them why (out of stock, can't make the date…) so they can order elsewhere.");
      const org = db.orgs.find((x) => x.id === o.rooferId)!;
      const s = db.outsideSuppliers.find((x) => x.id === o.supplierId);
      o.reply = { at: now, action: v.action, date: v.action === "confirm" ? v.date : undefined, note: v.note || undefined };
      o.status = v.action === "confirm" ? "confirmed" : "declined";
      const late = v.action === "confirm" && v.date! > o.deliverBy;
      const who = s?.name ?? "The supplier";
      const day = v.date ? new Date(`${v.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) : "";
      const what = v.action === "confirm"
        ? `delivery confirmed by ${who} for ${day}${late ? " — later than you asked" : ""}${v.note ? ` (“${v.note}”)` : ""}`
        : `${who} can't supply it: “${v.note}” — order elsewhere`;
      o.log.push({ at: now, text: `Supplier: ${what}` });
      notify(db, org.id, `${o.ref} (${o.siteName}): ${what}`, "/r/orders#outside", v.action === "decline" || late ? "warning" : "info", ["owner", "office"]);
      recordJobDelivery(db, { id: o.ref, jobId: o.jobId, rooferId: o.rooferId }, what, who, now, v.action === "confirm", "/r/orders#outside");
    });
  } catch (e) {
    if (e instanceof UserError) return fail(e.message);
    console.error("[supplierReply]", e);
    return fail("Something went wrong. Please try again, or phone them.");
  }
  revalidatePath("/", "layout");
  deliverSoon();
  return { ok: true };
}
