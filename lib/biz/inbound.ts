import "server-only";
// Lorries coming in from manufacturers to a supplier's yard: depot, route, stage, ETA and what's on board
// (with the yard bay it goes to and which roofer orders it's already reserved for).
import type { Db } from "../types";
import { placeOf } from "./weathermap";
import { route } from "./routes";
import { allocate } from "../engine";
import { demoMode } from "../session";
import { inboundStage, lorryMinutes, manufacturerOf, STAGE_LABEL, type InboundStage } from "./manufacturers";

export type InboundLine = { sku: string; name: string; qty: number; unit: string; bay: string; reserved: { orderId: string; roofer: string; color: string; qty: number }[] };
export type InboundDelivery = {
  id: string; vendor: string; color: string; depot: string; confirmedDepot: boolean; mode: "road" | "sea";
  stage: InboundStage; stageLabel: string; expectedAt?: string; createdAt: string; confirmedAt?: string; dispatchedAt?: number; arrivedAt?: number;
  etaAt?: number; haulier?: string; vehicle?: string;
  from: [number, number]; yard: [number, number]; route: [number, number][]; miles: number; minutes: number; roadRoute: boolean;
  lines: InboundLine[]; units: number; demo: boolean;
};

export async function inboundDeliveries(db: Db, supplierId: string, now: number): Promise<InboundDelivery[]> {
  const sup = db.orgs.find((o) => o.id === supplierId);
  if (!sup) return [];
  const y = placeOf(sup.town, sup.id);
  const yard: [number, number] = [y.lng, y.lat];
  const { poAlloc } = allocate(db, supplierId);
  const pos = db.purchaseOrders.filter((p) => p.supplierId === supplierId && (p.status === "sent" || (p.status === "received" && now - Date.parse(p.receivedAt ?? "0") < 86_400_000)));
  const rank = (s: InboundStage) => ({ on_the_way: 0, confirmed: 1, ordered: 2, arrived: 3 } as Record<string, number>)[s] ?? 4;
  const list = await Promise.all(pos.map(async (p): Promise<InboundDelivery> => {
    const m = manufacturerOf(p.vendor);
    const from: [number, number] = m?.pos ?? yard;
    let coords: [number, number][], miles: number, minutes: number, road: boolean;
    if (m?.mode === "sea") {
      // Sea leg drawn as a straight line; journey time = the days between leaving and the due date.
      coords = [from, yard];
      miles = 1100;
      const start = p.dispatchedAt ? Date.parse(p.dispatchedAt) : now;
      minutes = Math.max(24 * 60, Math.round(((p.expectedAt ? Date.parse(`${p.expectedAt}T10:00:00Z`) : start + 4 * 86_400_000) - start) / 60_000));
      road = false;
    } else {
      const r = await route(from, yard);
      coords = r.coords; miles = r.miles; minutes = lorryMinutes(r.minutes); road = r.road;
    }
    const stage = inboundStage(p);
    const dispatched = p.dispatchedAt ? Date.parse(p.dispatchedAt) : undefined;
    const lines = p.lines.map((l) => {
      const prod = db.products.find((x) => x.sku === l.sku && x.supplierId === supplierId);
      return {
        sku: l.sku, name: prod?.name ?? l.sku, qty: l.qty, unit: prod?.unit ?? "", bay: prod?.location ?? "",
        reserved: (poAlloc.get(`${p.id}|${l.sku}`) ?? []).map((a) => { const r = db.orgs.find((o) => o.id === a.rooferId); return { orderId: a.orderId, roofer: r?.short ?? "", color: r?.color ?? "#64748b", qty: a.qty }; }),
      };
    });
    return {
      id: p.id, vendor: m?.name ?? p.vendor, color: m?.color ?? "#64748b", depot: m?.depot ?? "Depot not set — confirm with the manufacturer", confirmedDepot: !!m?.confirmed, mode: m?.mode ?? "road",
      stage, stageLabel: STAGE_LABEL[stage], expectedAt: p.expectedAt, createdAt: p.createdAt, confirmedAt: p.confirmedAt, dispatchedAt: dispatched, arrivedAt: p.receivedAt ? Date.parse(p.receivedAt) : undefined,
      etaAt: p.etaAt ? Date.parse(p.etaAt) : dispatched ? dispatched + minutes * 60_000 : undefined, haulier: p.haulier, vehicle: p.vehicle,
      from, yard, route: coords, miles, minutes, roadRoute: road, lines, units: p.lines.reduce((s, l) => s + l.qty, 0),
      // Demo data only: lorries that "left" when the demo was set up keep driving their route on a loop, clearly labelled.
      demo: demoMode() && stage === "on_the_way" && !!p.dispatchedAt && p.dispatchedAt <= db.seededAt,
    };
  }));
  return list.sort((a, b) => rank(a.stage) - rank(b.stage) || (a.expectedAt ?? "9").localeCompare(b.expectedAt ?? "9"));
}
