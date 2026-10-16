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
