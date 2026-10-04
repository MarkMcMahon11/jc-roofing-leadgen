import type { Db, Order, Org, User } from "./types";
import { ACCEPT_ALERT_MIN, orderValue, waitingMinutes } from "./engine";

export type OrderRow = {
  id: string; roofer: string; rooferColor: string; jobRef: string; site: string; status: Order["status"]; neededBy: string; window: Order["window"];
  fulfilment: Order["fulfilment"]; value: number; lines: number; channel: Order["channel"]; createdAt: string; updatedAt: string; van?: string;
  flags: string[]; // short human warnings
};

export function orderRow(db: Db, o: Order, now = Date.now()): OrderRow {
  const roofer = db.orgs.find((x) => x.id === o.rooferId);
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
    id: o.id, roofer: roofer?.short ?? o.rooferId, rooferColor: roofer?.color ?? "#555", jobRef: o.jobRef, site: o.siteAddress, status: o.status, neededBy: o.neededBy,
    window: o.window, fulfilment: o.fulfilment, value: orderValue(o, db.products), lines: o.lines.length, channel: o.channel, createdAt: o.createdAt, updatedAt: o.updatedAt, van: o.van, flags,
  };
}

export const notesFor = (db: Db, user: User, org: Org) =>
  db.notifications.filter((n) => n.orgId === org.id && (!n.roles || n.roles.includes(user.role)));

export const userName = (db: Db, id: string) => {
  const u = db.users.find((x) => x.id === id);
  if (!u) return id;
  const org = db.orgs.find((o) => o.id === u.orgId);
  return `${u.name}${org ? ` (${org.short})` : ""}`;
};

export const productOf = (db: Db, supplierId: string, sku: string) => db.products.find((p) => p.sku === sku && p.supplierId === supplierId);

import { stockRows } from "./engine";
/** What a roofer sees about availability: in stock / only N left / out (never the yard's full figures). */
export function catalogFor(db: Db, supplierId: string) {
  return stockRows(db, supplierId, Date.now())
    .sort((a, b) => a.product.category.localeCompare(b.product.category) || a.product.name.localeCompare(b.product.name))
    .map((s) => ({
      sku: s.product.sku, name: s.product.name, category: s.product.category, unit: s.product.unit, price: s.product.price,
      avail: (s.available <= 0 ? "out" : s.status === "low" ? "low" : "in") as "in" | "low" | "out", left: Math.max(0, s.available),
    }));
}
