import { describe, expect, it } from "vitest";
import { canMove, dispatchMovements, onHandMap, pickBlocker, reservedMap, roundUpTo, stockRows, DAY } from "./engine";
import { seedDb, SUPPLIER_ID } from "./seed";
import { estimate } from "./kits";
import type { Order, Product } from "./types";

const NOW = Date.parse("2026-10-05T12:00:00Z");
const P = (o: Partial<Product> = {}): Product => ({ sku: "X", supplierId: "s", name: "X", category: "c", unit: "u", price: 1, location: "", minLevel: 10, leadDays: 7, restockPack: 50, vendor: "v", active: true, ...o });
const order = (o: Partial<Order>): Order => ({ id: "HR-1", supplierId: "s", rooferId: "r", placedBy: "u", channel: "app", jobRef: "j", siteAddress: "a", fulfilment: "delivery", neededBy: "2026-10-06", window: "am", notes: "", status: "submitted", lines: [], events: [], createdAt: "", updatedAt: "", ...o });

describe("stock maths", () => {
  it("on hand is the sum of the ledger, reserved counts only orders not yet out", () => {
    const mv = [{ id: "1", at: "", supplierId: "s", sku: "X", qty: 100, kind: "opening" as const, by: "" }, { id: "2", at: "", supplierId: "s", sku: "X", qty: -30, kind: "dispatch" as const, by: "" }];
    expect(onHandMap(mv, "s").get("X")).toBe(70);
    const res = reservedMap([order({ status: "accepted", lines: [{ sku: "X", qty: 20 }] }), order({ status: "dispatched", lines: [{ sku: "X", qty: 99 }] }), order({ status: "cancelled", lines: [{ sku: "X", qty: 5 }] })], "s");
    expect(res.get("X")).toBe(20);
  });
  it("an approved substitute tops up the picked original — both are reserved and dispatched", () => {
    const o = order({ status: "picking", lines: [{ sku: "A", qty: 300, picked: 260, sub: { sku: "B", qty: 40, status: "approved" } }] });
    expect(reservedMap([o], "s").get("A")).toBe(260);
    expect(reservedMap([o], "s").get("B")).toBe(40);
    expect(dispatchMovements(o)).toEqual([{ sku: "A", qty: -260 }, { sku: "B", qty: -40 }]);
  });
  it("short picks dispatch only what was picked", () => {
    expect(dispatchMovements(order({ lines: [{ sku: "A", qty: 10, picked: 7, shortReason: "x" }] }))).toEqual([{ sku: "A", qty: -7 }]);
  });
  it("suggests a reorder when available falls to the reorder point, rounded to pack", () => {
    const now = NOW;
    const movements = [{ id: "o", at: new Date(now - 61 * DAY).toISOString(), supplierId: "s", sku: "X", qty: 700, kind: "opening" as const, by: "" }];
    for (let d = 1; d <= 60; d++) movements.push({ id: `d${d}`, at: new Date(now - d * DAY).toISOString(), supplierId: "s", sku: "X", qty: -10, kind: "dispatch" as never, by: "" });
    // 100 left, 10/day, lead 7 + safety 7 => reorder point 140
    const [r] = stockRows({ products: [P()], movements, orders: [], purchaseOrders: [] }, "s", now);
    expect(r.onHand).toBe(100);
    expect(r.perDay).toBeCloseTo(10);
    expect(r.reorderPoint).toBe(140);
    expect(r.status).toBe("low");
    expect(r.suggestQty % 50).toBe(0);
    expect(r.suggestQty).toBeGreaterThanOrEqual(350 + 10 - 100); // covers lead + 28 days + min level
    // once enough is on order, no further suggestion
    const [r2] = stockRows({ products: [P()], movements, orders: [], purchaseOrders: [{ id: "p", supplierId: "s", vendor: "v", lines: [{ sku: "X", qty: 400 }], status: "sent", createdAt: "", by: "" }] }, "s", now);
    expect(r2.suggestQty).toBe(0);
  });
  it("rounds up to pack sizes", () => {
    expect(roundUpTo(101, 50)).toBe(150);
    expect(roundUpTo(3.2, 1)).toBe(4);
  });
});

describe("order rules", () => {
  it("cannot mark ready until every line is ticked, shorts explained and swaps decided", () => {
    expect(pickBlocker(order({ lines: [{ sku: "A", qty: 5 }] }))).toMatch(/Tick/);
    expect(pickBlocker(order({ lines: [{ sku: "A", qty: 5, picked: 3 }] }))).toMatch(/reason/);
    expect(pickBlocker(order({ lines: [{ sku: "A", qty: 5, picked: 3, sub: { sku: "B", qty: 2, status: "proposed" } }] }))).toMatch(/approve/);
    expect(pickBlocker(order({ lines: [{ sku: "A", qty: 5, picked: 5 }] }))).toBeNull();
  });
  it("roofers can't move supplier steps; collect orders can't be dispatched", () => {
    expect(canMove(order({ status: "submitted" }), "accepted", "roofer")).toBeTruthy();
    expect(canMove(order({ status: "submitted" }), "accepted", "supplier")).toBeNull();
    expect(canMove(order({ status: "ready", fulfilment: "collect" }), "dispatched", "supplier")).toBeTruthy();
    expect(canMove(order({ status: "delivered" }), "cancelled", "roofer")).toBeTruthy();
  });
});

describe("seed", () => {
  it("never starts with negative stock, has orders in every live state and something to reorder", () => {
    const db = seedDb(NOW);
    const oh = onHandMap(db.movements, SUPPLIER_ID);
    for (const p of db.products) expect(oh.get(p.sku) ?? 0).toBeGreaterThanOrEqual(0);
    for (const s of ["submitted", "accepted", "picking", "ready", "dispatched", "delivered"]) expect(db.orders.some((o) => o.status === s)).toBe(true);
    const rows = stockRows(db, SUPPLIER_ID, NOW);
    expect(rows.some((r) => r.status !== "ok")).toBe(true);
    // everything low already sits on an auto-drafted purchase order waiting for "Approve & order"
    expect(rows.every((r) => r.suggestQty === 0)).toBe(true);
    expect(db.purchaseOrders.some((p) => p.auto && p.status === "draft")).toBe(true);
    expect(rows.filter((r) => r.status === "ok").length).toBeGreaterThan(rows.length / 2);
    expect(new Set(db.orders.map((o) => o.id)).size).toBe(db.orders.length);
  });
});

describe("estimates", () => {
  it("100 m² slate roof ≈ 2,100 slates", () => {
    const l = estimate("scotch-slate", 100, 10);
    expect(l.find((x) => x.sku === "SL-SP-5025")!.qty).toBe(2100);
    expect(l.every((x) => x.qty > 0 && Number.isInteger(x.qty))).toBe(true);
  });
});

describe("QA regressions", () => {
  it("draft purchase orders stop duplicate suggestions; no-demand items with no minimum aren't suggested", () => {
    const now = NOW;
    const movements = [{ id: "o", at: new Date(now - 61 * DAY).toISOString(), supplierId: "s", sku: "X", qty: 5, kind: "opening" as const, by: "" }];
    const draft = { id: "p", supplierId: "s", vendor: "v", lines: [{ sku: "X", qty: 500 }], status: "draft" as const, createdAt: "", by: "" };
    expect(stockRows({ products: [P()], movements, orders: [], purchaseOrders: [draft] }, "s", now)[0].suggestQty).toBe(0);
    expect(stockRows({ products: [P({ minLevel: 0 })], movements: [], orders: [], purchaseOrders: [] }, "s", now)[0].suggestQty).toBe(0);
  });
  it("gutter estimate never gives fractions; silly input is clamped", () => {
    expect(estimate("gutters", 10, 1.7).every((l) => Number.isInteger(l.qty))).toBe(true);
    expect(estimate("scotch-slate", Infinity, NaN)).toEqual([]);
  });
  it("seed ledger never dips below zero at any point in time", () => {
    const db = seedDb(NOW);
    const bal = new Map<string, number>();
    for (const m of [...db.movements].sort((a, b) => a.at.localeCompare(b.at) || b.qty - a.qty)) {
      bal.set(m.sku, (bal.get(m.sku) ?? 0) + m.qty);
      expect(bal.get(m.sku)!).toBeGreaterThanOrEqual(0);
    }
  });
  it("seed never dates anything in the future, and every supplier has something to reorder", () => {
    for (const now of [NOW, Date.parse("2026-03-29T12:00:00Z"), Date.parse("2026-10-05T23:30:00Z")]) {
      const db = seedDb(now);
      expect(db.movements.every((m) => Date.parse(m.at) <= now)).toBe(true);
      for (const s of db.orgs.filter((o) => o.kind === "supplier")) expect(db.purchaseOrders.some((p) => p.supplierId === s.id && p.status !== "cancelled")).toBe(true);
    }
  });
});
