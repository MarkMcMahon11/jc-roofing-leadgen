import type { Db, Order, Org, User } from "./types";
import { ACCEPT_ALERT_MIN, orderValue, waitingMinutes } from "./engine";

export type OrderRow = {
  id: string; roofer: string; rooferColor: string; supplier: string; supplierColor: string; jobRef: string; site: string; status: Order["status"]; neededBy: string; window: Order["window"];
  fulfilment: Order["fulfilment"]; value: number; lines: number; channel: Order["channel"]; createdAt: string; updatedAt: string; van?: string;
  placedByName: string; // who placed it
  pickerId?: string; driverId?: string; pickerName?: string; driverName?: string; // supplier staff on it
  flags: string[]; // short human warnings
};

export function orderRow(db: Db, o: Order, now = Date.now()): OrderRow {
  const roofer = db.orgs.find((x) => x.id === o.rooferId);
  const supplier = db.orgs.find((x) => x.id === o.supplierId);
  const flags: string[] = [];
  const w = waitingMinutes(o, now);
  if (w >= ACCEPT_ALERT_MIN) flags.push(`Not accepted for ${w >= 120 ? `${Math.round(w / 60)} h` : `${w} min`}`);
  if (o.lines.some((l) => l.sub?.status === "proposed")) flags.push("Substitute awaiting roofer");
  if (o.lines.some((l) => l.sub?.status === "declined")) flags.push("Substitute declined");
  if (o.lines.some((l) => l.picked !== undefined && l.picked < l.qty && l.sub?.status !== "approved")) flags.push("Short");
  if (o.issue?.open) flags.push("Problem reported");
  if (o.status === "ready" && o.fulfilment === "collect" && now - Date.parse(o.updatedAt) > 3 * 86_400_000) flags.push("Not collected for 3+ days");
  if ((o.status === "delivered" || o.status === "collected") && !o.receipt) flags.push("Not checked in");
  return {
    id: o.id, roofer: roofer?.short ?? o.rooferId, rooferColor: roofer?.color ?? "#555", supplier: supplier?.short ?? o.supplierId, supplierColor: supplier?.color ?? "#555", jobRef: o.jobRef, site: o.siteAddress, status: o.status, neededBy: o.neededBy,
    window: o.window, fulfilment: o.fulfilment, value: orderValue(o, db.products), lines: o.lines.length, channel: o.channel, createdAt: o.createdAt, updatedAt: o.updatedAt, van: o.van, flags,
    placedByName: db.users.find((u) => u.id === o.placedBy)?.name ?? "",
    pickerId: o.pickerId, driverId: o.driverId,
    pickerName: o.pickerId ? db.users.find((u) => u.id === o.pickerId)?.name : undefined,
    driverName: o.driverId ? db.users.find((u) => u.id === o.driverId)?.name : undefined,
  };
}

export const notesFor = (db: Db, user: User, org: Org) =>
  db.notifications.filter((n) => n.orgId === org.id && (!n.roles || n.roles.includes(user.role)) && (!n.userId || n.userId === user.id));

export const userName = (db: Db, id: string) => {
  const u = db.users.find((x) => x.id === id);
  if (!u) return id;
  const org = db.orgs.find((o) => o.id === u.orgId);
  return `${u.name}${org ? ` (${org.short})` : ""}`;
};

export const productOf = (db: Db, supplierId: string, sku: string) => db.products.find((p) => p.sku === sku && p.supplierId === supplierId);

import { stockRows, type StockRow } from "./engine";
/** What a roofer sees about availability: in stock / only N left / out (never the yard's full figures). */
export function catalogFor(db: Db, supplierId: string) {
  return stockRows(db, supplierId, Date.now())
    .sort((a, b) => a.product.category.localeCompare(b.product.category) || a.product.name.localeCompare(b.product.name))
    .map((s) => ({
      sku: s.product.sku, name: s.product.name, category: s.product.category, unit: s.product.unit, price: s.product.price,
      avail: (s.available <= 0 ? "out" : s.status === "low" ? "low" : "in") as "in" | "low" | "out", left: Math.max(0, s.available),
    }));
}

import { milesBetween } from "./geo";
export type Offer = { supplierId: string; name: string; short: string; color: string; town: string; price: number; left: number; onOrder: number; miles: number | null; trusted: boolean; unit: string; nextIn?: { vendor: string; eta?: string; onRoad: boolean } };

/** Every supplier's offer for every product, from one roofer's point of view (distance from their town, trusted flag). */
export function offersFor(db: Db, roofer: Org, now = Date.now()): Map<string, Offer[]> {
  const out = new Map<string, Offer[]>();
  for (const s of db.orgs.filter((o) => o.kind === "supplier")) {
    // The soonest delivery from a manufacturer for each item, so roofers can see when an empty shelf fills again
    const next = new Map<string, { vendor: string; eta?: string; onRoad: boolean }>();
    for (const p of db.purchaseOrders.filter((x) => x.supplierId === s.id && x.status === "sent").sort((a, b) => Number(b.stage === "on_the_way") - Number(a.stage === "on_the_way") || (a.expectedAt ?? "9").localeCompare(b.expectedAt ?? "9")))
      for (const l of p.lines) if (!next.has(l.sku)) next.set(l.sku, { vendor: p.vendor, eta: p.expectedAt, onRoad: p.stage === "on_the_way" });
    for (const r of stockRows(db, s.id, now)) {
      const arr = out.get(r.product.sku) ?? [];
      arr.push({ supplierId: s.id, name: s.name, short: s.short, color: s.color, town: s.town, price: r.product.price, left: Math.max(0, r.available), onOrder: r.onOrder, miles: milesBetween(roofer.town, s.town), trusted: !!roofer.trusted?.includes(s.id), unit: r.product.unit, nextIn: next.get(r.product.sku) });
      out.set(r.product.sku, arr);
    }
  }
  return out;
}

/** Best place to get `qty` of an item: trusted suppliers with enough first, then the nearest with enough, then cheapest. */
export function rankOffers(offers: Offer[], qty: number): Offer[] {
  const enough = (o: Offer) => (o.left >= Math.max(1, qty) ? 0 : 1);
  return [...offers].sort((a, b) => enough(a) - enough(b) || Number(b.trusted) - Number(a.trusted) || (a.miles ?? 999) - (b.miles ?? 999) || a.price - b.price);
}

// Read-only pages ask for the same yard's stock rows many times per request (one per low item); work them out once
// per database snapshot and keep them for a few seconds. Only used by page rendering, never inside a write.
const rowsMemo = new WeakMap<Db, Map<string, { at: number; rows: StockRow[] }>>();
function readRows(db: Db, supplierId: string, now: number) {
  let m = rowsMemo.get(db);
  if (!m) { m = new Map(); rowsMemo.set(db, m); }
  const hit = m.get(supplierId);
  if (hit && Math.abs(now - hit.at) < 5_000) return hit.rows;
  const rows = stockRows(db, supplierId, now);
  m.set(supplierId, { at: now, rows });
  return rows;
}

/** Other suppliers on the network that have this item in stock, nearest first (for a yard that has run out). */
export function elsewhere(db: Db, supplier: Org, sku: string, now = Date.now()) {
  return db.orgs
    .filter((o) => o.kind === "supplier" && o.id !== supplier.id)
    .map((o) => ({ org: o, row: readRows(db, o.id, now).find((r) => r.product.sku === sku), miles: milesBetween(supplier.town, o.town) }))
    .filter((x) => x.row && x.row.available > 0)
    .sort((a, b) => (a.miles ?? 999) - (b.miles ?? 999))
    .map((x) => ({ id: x.org.id, short: x.org.short, color: x.org.color, miles: x.miles, left: x.row!.available, price: x.row!.product.price }));
}

/** One "Order again" line for a stock row: the suggested amount, or one manufacturer pack if nothing is suggested. */
export function againLine(r: StockRow) {
  return { sku: r.product.sku, name: r.product.name, unit: r.product.unit, qty: r.suggestQty || r.product.restockPack, pack: r.product.restockPack };
}
