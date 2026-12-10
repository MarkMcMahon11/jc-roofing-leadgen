// Pure business rules: no I/O. Everything here is unit-tested in engine.test.ts.
import type { Db, Movement, Order, OrderLine, OrderStatus, Product, PurchaseOrder } from "./types";

export const DAY = 86_400_000;
/** Orders in these states hold stock aside for the roofer. */
export const RESERVING: OrderStatus[] = ["submitted", "accepted", "picking", "ready"];
export const OPEN: OrderStatus[] = ["submitted", "accepted", "picking", "ready", "dispatched"];
/** Days of demand kept as a buffer on top of the restock lead time. */
export const SAFETY_DAYS = 7;
/** After a restock, aim to hold this many days of demand. */
export const COVER_TARGET_DAYS = 28;
/** Demand is measured over this window. */
export const USAGE_WINDOW_DAYS = 60;

export const key = (supplierId: string, sku: string) => `${supplierId}|${sku}`;

/** On-hand per sku = sum of the ledger. */
export function onHandMap(movements: Movement[], supplierId: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const mv of movements) if (mv.supplierId === supplierId) m.set(mv.sku, (m.get(mv.sku) ?? 0) + mv.qty);
  return m;
}

/** What a line actually leaves the yard as: the picked quantity of the original, plus an approved substitute (a top-up). */
export function effectiveLines(l: OrderLine): { sku: string; qty: number }[] {
  const out = [{ sku: l.sku, qty: l.picked ?? l.qty }];
  if (l.sub?.status === "approved") out.push({ sku: l.sub.sku, qty: l.sub.qty });
  return out.filter((x) => x.qty > 0);
}
/** Total units a line delivers (original picked + approved substitute). */
export const lineTotal = (l: OrderLine) => effectiveLines(l).reduce((s, e) => s + e.qty, 0);

/** Stock held for open orders that have not left the yard yet. */
export function reservedMap(orders: Order[], supplierId: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const o of orders) {
    if (o.supplierId !== supplierId || !RESERVING.includes(o.status)) continue;
    for (const l of o.lines) for (const e of effectiveLines(l)) m.set(e.sku, (m.get(e.sku) ?? 0) + e.qty);
  }
  return m;
}

/** Quantity on restock purchase orders that have been sent but not received. */
export function onOrderMap(pos: PurchaseOrder[], supplierId: string, statuses: PurchaseOrder["status"][] = ["sent", "draft"]): Map<string, number> {
  const m = new Map<string, number>();
  for (const po of pos) {
    if (po.supplierId !== supplierId || !statuses.includes(po.status)) continue; // drafts count, so the same item isn't suggested twice
    for (const l of po.lines) m.set(l.sku, (m.get(l.sku) ?? 0) + l.qty);
  }
  return m;
}

/** Units that left the yard (dispatches minus returns) per sku in [from, to). */
export function usageMap(movements: Movement[], supplierId: string, from: number, to: number): Map<string, number> {
  const m = new Map<string, number>();
  for (const mv of movements) {
    if (mv.supplierId !== supplierId || (mv.kind !== "dispatch" && mv.kind !== "return")) continue;
    const t = Date.parse(mv.at);
    if (t < from || t >= to) continue;
    m.set(mv.sku, (m.get(mv.sku) ?? 0) - mv.qty);
  }
  return m;
}

export type StockStatus = "out" | "low" | "ok";
export type StockRow = {
  product: Product;
  onHand: number;
  reserved: number;
  available: number;
  onOrder: number; // on purchase orders already sent to the manufacturer
  drafted: number; // on draft purchase orders waiting for approval
  perDay: number; // average units out of the yard per day
  coverDays: number | null; // available / perDay, null = no recent demand
  reorderPoint: number;
  status: StockStatus;
  trendPct: number | null; // last 14 days vs the 46 before, per day
  suggestQty: number; // 0 = nothing to buy
  reason: string;
};

export const roundUpTo = (n: number, pack: number) => (pack > 1 ? Math.ceil(n / pack) * pack : Math.ceil(n));

/**
 * One row per product with everything the yard needs to decide what to buy.
 * Reorder point = max(minimum level, demand over (lead time + safety days)).
 * When available stock (minus nothing already on order) is at or below it, suggest enough to cover
 * lead time + target cover + everything already reserved, rounded up to the manufacturer's pack.
 */
export function stockRows(db: Pick<Db, "products" | "movements" | "orders" | "purchaseOrders">, supplierId: string, now: number): StockRow[] {
  const onHand = onHandMap(db.movements, supplierId);
  const reserved = reservedMap(db.orders, supplierId);
  const onOrder = onOrderMap(db.purchaseOrders, supplierId);
  const sentMap = onOrderMap(db.purchaseOrders, supplierId, ["sent"]);
  const usage = usageMap(db.movements, supplierId, now - USAGE_WINDOW_DAYS * DAY, now);
  const recent = usageMap(db.movements, supplierId, now - 14 * DAY, now);
  const before = usageMap(db.movements, supplierId, now - USAGE_WINDOW_DAYS * DAY, now - 14 * DAY);

  return db.products
    .filter((p) => p.supplierId === supplierId && p.active)
    .map((p) => {
      const oh = onHand.get(p.sku) ?? 0;
      const res = reserved.get(p.sku) ?? 0;
      const avail = oh - res;
      const ord = onOrder.get(p.sku) ?? 0;
      const perDay = Math.max(0, (usage.get(p.sku) ?? 0) / USAGE_WINDOW_DAYS);
      const coverDays = perDay > 0 ? avail / perDay : null;
      const reorderPoint = Math.max(p.minLevel, Math.ceil(perDay * (p.leadDays + SAFETY_DAYS)));
      const rDay = (recent.get(p.sku) ?? 0) / 14;
      const bDay = (before.get(p.sku) ?? 0) / (USAGE_WINDOW_DAYS - 14);
      const trendPct = bDay > 0 ? Math.round(((rDay - bDay) / bDay) * 100) : null;
      const status: StockStatus = avail <= 0 ? "out" : avail <= reorderPoint ? "low" : "ok";

      let suggestQty = 0;
      let reason = "";
      const position = avail + ord; // what we'll have once open purchase orders land
      if (position <= reorderPoint && !(perDay === 0 && p.minLevel === 0)) {
        const target = Math.max(p.minLevel, Math.ceil(perDay * (p.leadDays + COVER_TARGET_DAYS))) + p.minLevel;
        suggestQty = Math.max(p.restockPack, roundUpTo(target - position, p.restockPack));
        const bits = [
          avail <= 0 ? `nothing available (${res} reserved for orders)` : `${avail} available`,
          perDay > 0 ? `selling ~${fmtQty(perDay)}/day` : "no sales in 60 days",
          `${p.leadDays}-day lead time`,
        ];
        if (ord > 0) bits.push(`${ord} already on order`);
        if (trendPct !== null && trendPct >= 20) bits.push(`demand up ${trendPct}% lately`);
        reason = bits.join(" · ");
      } else if (ord > 0 && avail <= reorderPoint) {
        reason = `${ord} on order covers it`;
      }
      return { product: p, onHand: oh, reserved: res, available: avail, onOrder: sentMap.get(p.sku) ?? 0, drafted: ord - (sentMap.get(p.sku) ?? 0), perDay, coverDays, reorderPoint, status, trendPct, suggestQty, reason };
    });
}

export const fmtQty = (n: number) => (n >= 10 || Number.isInteger(n) ? String(Math.round(n)) : n.toFixed(1));

/** Who may move an order from one state to the next. */
export const TRANSITIONS: Record<OrderStatus, { to: OrderStatus; side: "roofer" | "supplier" | "both" }[]> = {
  submitted: [{ to: "accepted", side: "supplier" }, { to: "cancelled", side: "both" }],
  accepted: [{ to: "picking", side: "supplier" }, { to: "cancelled", side: "both" }],
  picking: [{ to: "ready", side: "supplier" }, { to: "cancelled", side: "supplier" }],
  ready: [{ to: "dispatched", side: "supplier" }, { to: "collected", side: "supplier" }, { to: "cancelled", side: "supplier" }],
  dispatched: [{ to: "delivered", side: "supplier" }],
  delivered: [],
  collected: [],
  cancelled: [],
};

export function canMove(order: Order, to: OrderStatus, side: "roofer" | "supplier"): string | null {
  const t = TRANSITIONS[order.status].find((x) => x.to === to);
  if (!t) return `An order that is ${STATUS_LABEL[order.status].toLowerCase()} can't become ${STATUS_LABEL[to].toLowerCase()}.`;
  if (t.side !== "both" && t.side !== side) return "That step belongs to the other side.";
  if (to === "dispatched" && order.fulfilment !== "delivery") return "This order is for collection.";
  if (to === "collected" && order.fulfilment !== "collect") return "This order is for delivery.";
  if (to === "ready") {
    const blocker = pickBlocker(order);
    if (blocker) return blocker;
  }
  return null;
}

/** An order can only be marked ready when every line has been physically checked and any short or swap is explained/agreed. */
export function pickBlocker(order: Order): string | null {
  for (const l of order.lines) if (l.sub?.status === "proposed") return "Waiting for the roofer to approve a substitute.";
  for (const l of order.lines) {
    if (l.picked === undefined) return "Tick every line on the pick list first.";
    if (l.picked < l.qty && !l.shortReason?.trim() && l.sub?.status !== "approved") return "Give a reason for every short line.";
  }
  return null;
}

/** Stock movements written when goods leave the yard (dispatch or collection). */
export function dispatchMovements(order: Order): { sku: string; qty: number }[] {
  const out = new Map<string, number>();
  for (const l of order.lines) for (const e of effectiveLines(l)) out.set(e.sku, (out.get(e.sku) ?? 0) + e.qty);
  return [...out].map(([sku, qty]) => ({ sku, qty: -qty }));
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  submitted: "New",
  accepted: "Accepted",
  picking: "Being picked",
  ready: "Ready",
  dispatched: "Out for delivery",
  delivered: "Delivered",
  collected: "Collected",
  cancelled: "Cancelled",
};

export const orderValue = (o: Order, products: Product[]) =>
  o.lines.reduce((s, l) => s + effectiveLines(l).reduce((t, e) => {
    const p = products.find((x) => x.sku === e.sku && x.supplierId === o.supplierId);
    return t + (p ? p.price * e.qty : 0);
  }, 0), 0);

/** When the goods left the yard (the dispatched/collected event), for dating sales. */
export const shippedAt = (o: Order) => o.events.find((e) => e.kind === "dispatched" || e.kind === "collected" || e.kind === "delivered")?.at ?? o.updatedAt;

/** Minutes a new order has waited for the supplier to accept it. */
export const waitingMinutes = (o: Order, now: number) => (o.status === "submitted" ? Math.floor((now - Date.parse(o.createdAt)) / 60_000) : 0);
/** New orders older than this are flagged so nothing sits unread. */
export const ACCEPT_ALERT_MIN = 30;

/** Is this order due on/before the given day and not yet out of the yard? */
export const isDueBy = (o: Order, ymd: string) => RESERVING.includes(o.status) && o.neededBy <= ymd;

/**
 * Keep a draft purchase order ready for every item at or below its reorder point, one per trusted manufacturer,
 * so the manager only has to press "Approve & order". Items the manager removed from an auto draft in the last
 * 7 days aren't re-added. Mutates `db`; returns how many lines were added.
 */
export function autoDraft(db: Db, supplierId: string, now: number): number {
  const recentlyDismissed = new Set(
    db.purchaseOrders
      .filter((p) => p.supplierId === supplierId && p.auto && p.status === "cancelled" && now - Date.parse(p.createdAt) < 7 * DAY)
      .flatMap((p) => p.lines.map((l) => l.sku)),
  );
  let added = 0;
  for (const r of stockRows(db, supplierId, now)) {
    if (r.suggestQty <= 0 || recentlyDismissed.has(r.product.sku)) continue;
    let po = db.purchaseOrders.find((p) => p.supplierId === supplierId && p.auto && p.status === "draft" && p.vendor === r.product.vendor);
    if (!po) {
      po = { id: `PO-${++db.counters.po}`, supplierId, vendor: r.product.vendor, lines: [], status: "draft", auto: true, createdAt: new Date(now).toISOString(), by: "system" };
      db.purchaseOrders.push(po);
    }
    const line = po.lines.find((l) => l.sku === r.product.sku);
    if (line) line.qty += r.suggestQty;
    else po.lines.push({ sku: r.product.sku, qty: r.suggestQty });
    const lead = Math.max(...po.lines.map((l) => db.products.find((p) => p.sku === l.sku && p.supplierId === supplierId)?.leadDays ?? 7));
    po.expectedAt = new Date(now + lead * DAY).toISOString().slice(0, 10);
    added++;
  }
  return added;
}

export type LineCover = { fromStock: number; incoming: { poId: string; qty: number; eta?: string; draft: boolean; vendor?: string; onRoad?: boolean }[]; uncovered: number };
export type PoLineAlloc = { orderId: string; rooferId: string; qty: number }[];

/**
 * Who gets what, first come first served (earliest "needed" date, then earliest order):
 * open orders are covered from yard stock first, then from purchase orders on their way (sent, soonest first),
 * then from drafts waiting for approval. Nothing is stored — this is worked out fresh from the data every time,
 * so when a delivery is booked in, the waiting orders are covered automatically.
 */
export function allocate(db: Pick<Db, "orders" | "movements" | "purchaseOrders">, supplierId: string) {
  const onHand = onHandMap(db.movements, supplierId);
  const pos = db.purchaseOrders
    .filter((p) => p.supplierId === supplierId && (p.status === "sent" || p.status === "draft"))
    .sort((a, b) => (a.status === b.status ? Number(b.stage === "on_the_way") - Number(a.stage === "on_the_way") || (a.expectedAt ?? "9").localeCompare(b.expectedAt ?? "9") : a.status === "sent" ? -1 : 1));
  const poLeft = new Map<string, number>(); // `${poId}|${sku}` -> qty still unallocated
  for (const p of pos) for (const l of p.lines) poLeft.set(`${p.id}|${l.sku}`, (poLeft.get(`${p.id}|${l.sku}`) ?? 0) + l.qty);
  const stockLeft = new Map(onHand);
  const lines = new Map<string, LineCover>(); // `${orderId}|${lineIdx}|${sku}`
  const poAlloc = new Map<string, PoLineAlloc>(); // `${poId}|${sku}`

  const open = db.orders.filter((o) => o.supplierId === supplierId && RESERVING.includes(o.status))
    .sort((a, b) => a.neededBy.localeCompare(b.neededBy) || a.createdAt.localeCompare(b.createdAt));
  for (const o of open) {
    o.lines.forEach((l, i) => {
      for (const e of effectiveLines(l)) {
        let need = e.qty;
        const fromStock = Math.max(0, Math.min(need, stockLeft.get(e.sku) ?? 0));
        stockLeft.set(e.sku, (stockLeft.get(e.sku) ?? 0) - fromStock);
        need -= fromStock;
        const incoming: LineCover["incoming"] = [];
        for (const p of pos) {
          if (need <= 0) break;
          const k = `${p.id}|${e.sku}`;
          const left = poLeft.get(k) ?? 0;
          if (left <= 0) continue;
          const take = Math.min(left, need);
          poLeft.set(k, left - take);
          need -= take;
          incoming.push({ poId: p.id, qty: take, eta: p.expectedAt, draft: p.status === "draft", vendor: p.vendor, onRoad: p.stage === "on_the_way" });
          const arr = poAlloc.get(k) ?? [];
          arr.push({ orderId: o.id, rooferId: o.rooferId, qty: take });
          poAlloc.set(k, arr);
        }
        lines.set(`${o.id}|${i}|${e.sku}`, { fromStock, incoming, uncovered: need });
      }
    });
  }
  return { lines, poAlloc, poLeft };
}

/** Orders that can't be fully filled from the yard right now, with what's covering the gap. */
export function waitingOrders(db: Db, supplierId: string) {
  const { lines } = allocate(db, supplierId);
  const waiting = new Map<string, { sku: string; short: number; incoming: LineCover["incoming"]; uncovered: number }[]>();
  for (const [k, c] of lines) {
    if (c.incoming.length === 0 && c.uncovered === 0) continue;
    const [orderId, , sku] = k.split("|");
    const arr = waiting.get(orderId) ?? [];
    arr.push({ sku, short: c.incoming.reduce((s, x) => s + x.qty, 0) + c.uncovered, incoming: c.incoming, uncovered: c.uncovered });
    waiting.set(orderId, arr);
  }
  return waiting;
}
