import "server-only";
// Everything the live delivery tracker shows: each delivery's yard, site, road route, status steps, ETA and van position.
import type { Db, Order } from "../types";
import { placeOf } from "./weathermap";
import { route } from "./routes";
import { STATUS_LABEL } from "../engine";
import { demoMode } from "../session";

export type TrackStep = { key: string; label: string; done: boolean; at?: string };
export type TrackedDelivery = {
  id: string; status: Order["status"]; statusLabel: string; jobRef: string; neededBy: string; window: Order["window"];
  supplier: { name: string; color: string }; roofer: { name: string; color: string };
  yard: [number, number]; site: [number, number]; siteAddress: string; yardTown: string;
  route: [number, number][]; miles: number; minutes: number; roadRoute: boolean;
  departedAt?: number; deliveredAt?: number; van?: string; driver?: string; podName?: string; receivedBy?: string; receivedAt?: number;
  gps?: { lng: number; lat: number; at: number }; demo: boolean; steps: TrackStep[];
};

const STEP_ORDER: { key: string; label: string; kinds: string[] }[] = [
  { key: "accepted", label: "Accepted", kinds: ["accepted"] },
  { key: "picked", label: "Picked", kinds: ["ready"] },
  { key: "loaded", label: "On the way", kinds: ["dispatched"] },
  { key: "delivered", label: "Delivered", kinds: ["delivered"] },
];
const RANK: Record<Order["status"], number> = { submitted: 0, accepted: 1, picking: 1, ready: 2, dispatched: 3, delivered: 4, collected: 4, cancelled: -1 };

/** Deliveries to show: open ones going out by van, plus today's finished ones. Scope to one supplier or one roofer. */
export async function trackedDeliveries(db: Db, scope: { supplierId?: string; rooferId?: string; orderId?: string; orderIds?: Set<string> }, now: number): Promise<TrackedDelivery[]> {
  const today = new Date(now).toISOString().slice(0, 10);
  const list = db.orders.filter((o) => o.fulfilment === "delivery" && o.status !== "cancelled" &&
    (!scope.supplierId || o.supplierId === scope.supplierId) && (!scope.rooferId || o.rooferId === scope.rooferId) && (!scope.orderId || o.id === scope.orderId) && (!scope.orderIds || scope.orderIds.has(o.id)) &&
    (["submitted", "accepted", "picking", "ready", "dispatched"].includes(o.status) || (o.status === "delivered" && (o.podAt ?? o.updatedAt).slice(0, 10) === today)))
    .sort((a, b) => RANK[b.status] - RANK[a.status] || a.neededBy.localeCompare(b.neededBy))
    .slice(0, 60);
  return Promise.all(list.map(async (o) => {
    const sup = db.orgs.find((x) => x.id === o.supplierId)!, roof = db.orgs.find((x) => x.id === o.rooferId)!;
    const y = placeOf(sup.town, sup.id), s = placeOf((o.siteAddress.split(",").pop() ?? "").trim() || roof.town, o.id);
    const r = await route([y.lng, y.lat], [s.lng, s.lat]);
    const ev = (k: string) => [...o.events].reverse().find((e) => e.kind === k)?.at;
    const departed = ev("dispatched");
    const rank = RANK[o.status];
    const steps = STEP_ORDER.map((st, i) => ({ key: st.key, label: st.label, done: rank >= i + 1, at: st.kinds.map(ev).find(Boolean) }));
    const gps = o.track && now - Date.parse(o.track.at) < 15 * 60_000 ? { lng: o.track.lng, lat: o.track.lat, at: Date.parse(o.track.at) } : undefined;
    return {
      id: o.id, status: o.status, statusLabel: STATUS_LABEL[o.status], jobRef: o.jobRef, neededBy: o.neededBy, window: o.window,
      supplier: { name: sup.short, color: sup.color }, roofer: { name: roof.short, color: roof.color },
      yard: [y.lng, y.lat], site: [s.lng, s.lat], siteAddress: o.siteAddress, yardTown: sup.town,
      route: r.coords, miles: r.miles, minutes: r.minutes, roadRoute: r.road,
      departedAt: departed ? Date.parse(departed) : undefined, deliveredAt: o.podAt ? Date.parse(o.podAt) : undefined, receivedBy: o.roofReceived?.name, receivedAt: o.roofReceived ? Date.parse(o.roofReceived.at) : undefined, van: o.van, driver: o.driverId ? db.users.find((u) => u.id === o.driverId)?.name : undefined, podName: o.podName,
      // Demo data only: vans that "left" when the demo was set up keep driving their route on a loop, clearly labelled.
      gps, demo: demoMode() && !o.track && o.status === "dispatched" && !!departed && departed <= db.seededAt,
      steps,
    };
  }));
}
