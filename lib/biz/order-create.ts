// Creating an order — shared by the order form, phone/counter orders and one-tap site deliveries, so every path
// runs the same checks, the same job record and the same supplier notification.
import type { Db, Order, Org, User } from "../types";
import { no, notify } from "../act";
import { recordJobDelivery } from "./common";

export type NewOrder = {
  rooferId: string; jobId?: string; channel: Order["channel"]; jobRef: string; siteAddress: string;
  fulfilment: Order["fulfilment"]; neededBy: string; window: Order["window"]; notes: string; lines: { sku: string; qty: number }[];
};

export function insertOrder(db: Db, user: User, org: Org, supplier: Org, v: NewOrder, now: string, how?: string): Order {
  const merged = new Map<string, number>();
  for (const l of v.lines) {
    if (!db.products.some((p) => p.sku === l.sku && p.supplierId === supplier.id && p.active)) no("One of the items is no longer sold.");
    merged.set(l.sku, (merged.get(l.sku) ?? 0) + l.qty);
  }
  const short = (id: string) => db.orgs.find((o) => o.id === id)?.short ?? id;
  const id = `${supplier.code ?? "OR"}-${++db.counters.order}`;
  const order: Order = {
    id, supplierId: supplier.id, rooferId: v.rooferId, placedBy: user.id, channel: v.channel, jobRef: v.jobRef, siteAddress: v.fulfilment === "collect" ? "Collect from yard" : v.siteAddress,
    fulfilment: v.fulfilment, neededBy: v.neededBy, window: v.window, notes: v.notes, status: "submitted",
    lines: [...merged].map(([sku, qty]) => ({ sku, qty })),
    jobId: org.kind === "roofer" && v.jobId && db.jobs.some((j) => j.id === v.jobId && j.rooferId === org.id) ? v.jobId : undefined,
    events: [{ at: now, by: user.id, kind: "submitted", text: org.kind === "supplier" ? `Logged by ${user.name} (${v.channel} order)` : how ?? "Order placed" }],
    createdAt: now, updatedAt: now,
  };
  db.orders.push(order);
  recordJobDelivery(db, order, `ordered from ${supplier.short} for ${order.neededBy} (${order.window === "am" ? "morning" : order.window === "pm" ? "afternoon" : "any time"})${org.kind === "supplier" ? ` — logged by ${supplier.short} (${v.channel})` : ` by ${user.name}`}`, user.id, now, true);
  notify(db, supplier.id, `New order ${id} from ${short(v.rooferId)} — needed ${v.neededBy}`, `/s/orders/${id}`, "action", ["manager", "counter"]);
  if (org.kind === "supplier") notify(db, v.rooferId, `${supplier.short} logged order ${id} for you (${v.channel}). Check it's right.`, `/r/orders/${id}`, "action");
  return order;
}

/** Staff orders above this (trade value, ex VAT) wait for the owner's OK before the supplier sees them. */
export const HOLD_OVER = 1500;

/** Why an order placed by this person should wait for the owner (empty = send it now). */
export function holdReasons(db: Db, user: User, org: Org, supplier: Org, v: NewOrder, nowMs: number): { value: number; reasons: string[] } {
  const price = (sku: string) => db.products.find((p) => p.sku === sku && p.supplierId === supplier.id)?.price ?? 0;
  const value = Math.round(v.lines.reduce((s, l) => s + price(l.sku) * l.qty, 0) * 100) / 100;
  if (org.kind !== "roofer" || user.role === "owner") return { value, reasons: [] };
  const reasons: string[] = [];
  if (value > HOLD_OVER) reasons.push(`Over £${HOLD_OVER.toLocaleString("en-GB")} of materials`);
  // Same items to the same site in the last 2 days, still open: probably ordered twice
  const skus = new Set(v.lines.map((l) => l.sku));
  // Same job (or, with no job, the same delivery address — never "collect from yard", which every collection shares)
  const sameSite = (jobId: string | undefined, addr: string, fulfilment: string) =>
    v.jobId ? jobId === v.jobId : v.fulfilment === "delivery" && fulfilment === "delivery" && addr === v.siteAddress;
  const OPENISH = ["submitted", "accepted", "picking", "ready", "dispatched"];
  const dup = db.orders.find((o) => o.rooferId === org.id && OPENISH.includes(o.status) && sameSite(o.jobId, o.siteAddress, o.fulfilment)
    && nowMs - Date.parse(o.createdAt) < 2 * 86_400_000 && o.lines.some((l) => skus.has(l.sku)));
  if (dup) reasons.push(`Looks like a repeat of ${dup.id} (same items, same site, ${new Date(dup.createdAt).toLocaleDateString("en-GB", { weekday: "short", timeZone: "Europe/London" })})`);
  const waiting = db.heldOrders.find((h) => h.rooferId === org.id && h.status === "waiting" && sameSite(h.order.jobId, h.order.siteAddress, h.order.fulfilment) && h.order.lines.some((l) => skus.has(l.sku)));
  if (waiting) reasons.push(`The same items are already waiting for your OK (${waiting.id})`);
  return { value, reasons };
}

/**
 * Place an order, or — if staff placed something big or a likely repeat — hold it for the owner (Money watch).
 * Returns the order id, or the hold id ("HOLD-…") with held = true.
 */
export function placeOrHold(db: Db, user: User, org: Org, supplier: Org, v: NewOrder, now: string, how?: string): { id: string; held: boolean } {
  const { value, reasons } = holdReasons(db, user, org, supplier, v, Date.parse(now));
  if (!reasons.length) return { id: insertOrder(db, user, org, supplier, v, now, how).id, held: false };
  const id = `HOLD-${db.heldOrders.length + 1001}`;
  db.heldOrders.push({ id, rooferId: org.id, supplierId: supplier.id, by: user.id, at: now, value, reasons, how, order: { ...v }, status: "waiting" });
  notify(db, org.id, `🛡️ ${user.name} wants to order £${value.toLocaleString("en-GB", { maximumFractionDigits: 0 })} of materials from ${supplier.short} for ${v.jobRef} — ${reasons.join("; ")}. Approve or reject it in Money watch.`, "/r/money/watch", "action", ["owner"]);
  return { id, held: true };
}
