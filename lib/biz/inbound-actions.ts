"use server";
import { act, fail, no, notify, type Result } from "../act";
import { allocate } from "../engine";
import { dateOnly } from "../format";
import { manufacturerOf } from "./manufacturers";
import { recordJobDelivery } from "./common";

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

/**
 * Record where a manufacturer delivery has got to: "confirmed" (the manufacturer confirmed the order and date) or
 * "on_the_way" (the lorry left their depot). The yard is told what's coming and which bays to clear, and every roofer
 * whose order is waiting on it is told their materials are on the way to the yard.
 */
export async function setInboundStage(poId: string, stage: "confirmed" | "on_the_way", info: { expectedAt?: string; etaAt?: string; haulier?: string; vehicle?: string } = {}): Promise<Result> {
  if (typeof poId !== "string" || (stage !== "confirmed" && stage !== "on_the_way") || typeof info !== "object" || !info) return fail("Invalid request.");
  const clean = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const expectedAt = clean(info.expectedAt, 10), etaAt = clean(info.etaAt, 30), haulier = clean(info.haulier, 60), vehicle = clean(info.vehicle, 20);
  const nowMs = Date.now(), inRange = (t: number) => t > nowMs - 2 * 86_400_000 && t < nowMs + 120 * 86_400_000;
  if (expectedAt && (!/^\d{4}-\d{2}-\d{2}$/.test(expectedAt) || new Date(`${expectedAt}T12:00:00Z`).toISOString().slice(0, 10) !== expectedAt || !inRange(Date.parse(`${expectedAt}T12:00:00Z`)))) return fail("Pick a date in the next few months.");
  if (etaAt && (Number.isNaN(Date.parse(etaAt)) || !inRange(Date.parse(etaAt)))) return fail("Pick an arrival time in the next few months.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "supplier" || !["manager", "counter", "yard"].includes(user.role)) no("Only the yard team can update deliveries coming in.");
    const po = db.purchaseOrders.find((p) => p.id === poId && p.supplierId === org.id) ?? no("Not found.");
    if (po.status !== "sent") no("This purchase order isn't on its way any more.");
    if (stage === "confirmed" && po.stage === "on_the_way") no("The lorry has already left.");
    if (expectedAt) po.expectedAt = expectedAt;
    if (haulier) po.haulier = haulier;
    if (vehicle) po.vehicle = vehicle.toUpperCase();
    const m = manufacturerOf(po.vendor);
    const maker = m?.name ?? po.vendor;
    const bays = (sku: string) => db.products.find((p) => p.sku === sku && p.supplierId === org.id);
    const what = po.lines.map((l) => { const p = bays(l.sku); return `${l.qty.toLocaleString("en-GB")} ${p?.unit ?? ""} ${p?.name ?? l.sku}${p?.location ? ` → ${p.location}` : ""}`; }).join("; ");
    if (stage === "confirmed") {
      po.stage = "confirmed";
      po.confirmedAt = now;
      notify(db, org.id, `${po.id}: ${maker} confirmed — due ${po.expectedAt ? dateOnly(po.expectedAt) : "date to follow"}. ${what}`, "/s/deliveries#in", "info", ["manager", "counter", "yard"]);
    } else if (po.stage === "on_the_way") {
      // Already on the road: just update the arrival time / lorry details, without telling everyone again
      if (etaAt) { po.etaAt = new Date(etaAt).toISOString(); po.expectedAt = po.etaAt.slice(0, 10); }
    } else {
      po.stage = "on_the_way";
      po.dispatchedAt = now;
      if (!po.confirmedAt) po.confirmedAt = now;
      if (etaAt) { po.etaAt = new Date(etaAt).toISOString(); po.expectedAt = po.etaAt.slice(0, 10); }
      const when = po.etaAt ? `${dateOnly(po.etaAt)} ${hhmm(po.etaAt)}` : po.expectedAt ? dateOnly(po.expectedAt) : "soon";
      notify(db, org.id, `🚛 ${po.id} left ${maker}${po.haulier ? ` (${po.haulier}${po.vehicle ? ` ${po.vehicle}` : ""})` : ""} — arriving ${when}. Clear space: ${what}`, "/s/deliveries#in", "action", ["manager", "counter", "yard"]);
      // Roofers waiting on this lorry
      const waiting = new Map<string, { rooferId: string; items: string[] }>();
      const { poAlloc } = allocate(db, org.id);
      for (const l of po.lines) for (const a of poAlloc.get(`${po.id}|${l.sku}`) ?? []) {
        const w = waiting.get(a.orderId) ?? { rooferId: a.rooferId, items: [] };
        w.items.push(`${a.qty.toLocaleString("en-GB")} × ${bays(l.sku)?.name ?? l.sku}`);
        waiting.set(a.orderId, w);
      }
      for (const [orderId, w] of waiting) {
        const o = db.orders.find((x) => x.id === orderId);
        if (!o) continue;
        o.events.push({ at: now, by: user.id, kind: "note", text: `Stock for this order is on the lorry from ${maker} to ${org.short} — due ${when}: ${w.items.join(", ")}` });
        recordJobDelivery(db, o, `stock on the lorry from ${maker} to ${org.short}, due ${when}`, user.id, now, false);
        notify(db, w.rooferId, `${orderId} (${o.jobRef}): the stock you're waiting on is on the lorry from ${maker} to ${org.short}, due ${when}. ${w.items.join(", ")}`, `/r/orders/${orderId}`, "info");
      }
    }
  });
}
