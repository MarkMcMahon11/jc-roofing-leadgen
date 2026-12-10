// "Needs attention" for a supplier yard: everything the manager / counter / yard / driver should act on today.
import type { Db, Role } from "../types";
import { ACCEPT_ALERT_MIN, RESERVING, stockRows, waitingMinutes } from "../engine";
import { ymd } from "../format";

export type SupplierAlert = { text: string; href: string; level: "info" | "action" | "warning"; roles?: Role[] };

export function supplierAlerts(db: Db, supplierId: string, now: number): SupplierAlert[] {
  const out: SupplierAlert[] = [];
  const mine = db.orders.filter((o) => o.supplierId === supplierId);
  const today = ymd(now);
  const roofer = (id: string) => db.orgs.find((o) => o.id === id)?.short ?? id;

  for (const o of mine.filter((o) => waitingMinutes(o, now) >= ACCEPT_ALERT_MIN))
    out.push({ text: `${o.id} from ${roofer(o.rooferId)} not accepted for ${Math.round(waitingMinutes(o, now) / 60) || 1} h — the roofer is waiting`, href: `/s/orders/${o.id}`, level: "warning", roles: ["manager", "counter"] });
  const dueNotPicked = mine.filter((o) => (o.status === "accepted" || o.status === "submitted") && o.neededBy <= today);
  if (dueNotPicked.length) out.push({ text: `${dueNotPicked.length} order${dueNotPicked.length === 1 ? "" : "s"} due today not picked yet`, href: "/s/orders", level: "warning", roles: ["manager", "counter", "yard"] });
  const toLoad = mine.filter((o) => o.status === "ready" && o.fulfilment === "delivery" && o.neededBy <= today);
  if (toLoad.length) out.push({ text: `${toLoad.length} order${toLoad.length === 1 ? "" : "s"} ready to load for today`, href: "/s/deliveries", level: "action", roles: ["manager", "driver"] });
  for (const o of mine.filter((o) => o.status === "ready" && o.fulfilment === "collect" && now - Date.parse(o.updatedAt) > 86_400_000))
    out.push({ text: `${o.id} (${roofer(o.rooferId)}) waiting for collection since ${ymd(Date.parse(o.updatedAt))} — give them a call`, href: `/s/orders/${o.id}`, level: "action", roles: ["manager", "counter"] });
  for (const o of mine.filter((o) => o.issue?.open))
    out.push({ text: `Problem on ${o.id} (${roofer(o.rooferId)}): ${o.issue!.text}`, href: `/s/orders/${o.id}`, level: "warning", roles: ["manager", "counter"] });
  for (const o of mine.filter((o) => o.lines.some((l) => l.sub?.status === "declined") && RESERVING.includes(o.status)))
    out.push({ text: `${roofer(o.rooferId)} declined a substitute on ${o.id} — sort the line before it goes out`, href: `/s/orders/${o.id}`, level: "action", roles: ["manager", "counter", "yard"] });

  const rows = stockRows(db, supplierId, now);
  const outNoPo = rows.filter((r) => r.status === "out" && r.onOrder === 0 && r.drafted === 0);
  if (outNoPo.length) out.push({ text: `${outNoPo.length} item${outNoPo.length === 1 ? "" : "s"} out of stock with nothing ordered: ${outNoPo.slice(0, 3).map((r) => r.product.name).join(", ")}`, href: "/s/reorder", level: "warning", roles: ["manager"] });
  const drafts = db.purchaseOrders.filter((p) => p.supplierId === supplierId && p.status === "draft");
  if (drafts.length) out.push({ text: `${drafts.length} purchase order${drafts.length === 1 ? "" : "s"} ready — approve & order before you run out`, href: "/s/reorder", level: "action", roles: ["manager"] });
  for (const p of db.purchaseOrders.filter((p) => p.supplierId === supplierId && p.status === "sent" && p.stage !== "on_the_way" && p.expectedAt && p.expectedAt < today))
    out.push({ text: `${p.id} from ${p.vendor} was due ${p.expectedAt} and hasn't been booked in — chase the manufacturer`, href: "/s/deliveries#in", level: "warning", roles: ["manager"] });
  const dueIn = db.purchaseOrders.filter((p) => p.supplierId === supplierId && p.status === "sent" && p.stage !== "on_the_way" && p.expectedAt === today);
  if (dueIn.length) out.push({ text: `${dueIn.length} manufacturer deliver${dueIn.length === 1 ? "y" : "ies"} due in today — book it in on Deliveries`, href: "/s/deliveries#in", level: "info", roles: ["manager", "counter", "yard"] });
  for (const p of db.purchaseOrders.filter((p) => p.supplierId === supplierId && p.status === "sent" && p.stage === "on_the_way" && (p.etaAt ?? p.expectedAt ?? "9").slice(0, 10) <= today))
    out.push({ text: `🚛 ${p.id} from ${p.vendor} is on the road to you today — clear the bays and book it in when it's unloaded`, href: "/s/deliveries#in", level: "action", roles: ["manager", "counter", "yard"] });
  const unchecked = mine.filter((o) => o.status === "dispatched" && now - Date.parse(o.updatedAt) > 10 * 3_600_000);
  if (unchecked.length) out.push({ text: `${unchecked.length} deliver${unchecked.length === 1 ? "y" : "ies"} still out on the van after 10 h — get it signed for and mark it delivered`, href: "/s/deliveries", level: "action", roles: ["manager", "driver"] });
  return out;
}
