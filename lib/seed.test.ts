import { describe, expect, it } from "vitest";
import { onHandMap, stockRows } from "./engine";
import { COMPACT_ROOFER, seedDb, SUPPLIER_ID } from "./seed";

const NOW = Date.parse("2026-11-13T12:00:00Z");

describe("Demo 1 seed (Healeys, Cairn Campbell and one customer)", () => {
  const db = seedDb(NOW, { compact: true });

  it("has only Healeys, Cairn Campbell and the system owner", () => {
    expect(db.orgs.map((o) => o.id).sort()).toEqual(["cairn", "healeys", "rooflink"]);
    const ids = new Set(db.orgs.map((o) => o.id));
    expect(db.users.every((u) => ids.has(u.orgId))).toBe(true);
  });

  it("keeps every order, product, stock movement and job between the two companies", () => {
    expect(db.orders.length).toBeGreaterThan(20);
    expect(db.orders.every((o) => o.supplierId === SUPPLIER_ID && o.rooferId === COMPACT_ROOFER)).toBe(true);
    expect(db.products.every((p) => p.supplierId === SUPPLIER_ID)).toBe(true);
    expect(db.movements.every((m) => m.supplierId === SUPPLIER_ID)).toBe(true);
    expect(db.purchaseOrders.every((p) => p.supplierId === SUPPLIER_ID)).toBe(true);
    expect(db.jobs.length).toBeGreaterThan(0);
    expect(db.jobs.every((j) => j.rooferId === COMPACT_ROOFER)).toBe(true);
    expect(new Set(db.orders.map((o) => o.id)).size).toBe(db.orders.length);
  });

  it("keeps Healeys' story: every live state, a swap to approve, one to check in, one with a problem, something to reorder", () => {
    for (const s of ["submitted", "accepted", "picking", "ready", "dispatched", "delivered"]) expect(db.orders.some((o) => o.status === s)).toBe(true);
    expect(db.orders.some((o) => o.lines.some((l) => l.sub?.status === "proposed"))).toBe(true);
    expect(db.orders.some((o) => o.status === "delivered" && !o.receipt)).toBe(true);
    expect(db.orders.some((o) => o.issue?.open)).toBe(true);
    const oh = onHandMap(db.movements, SUPPLIER_ID);
    for (const p of db.products) expect(oh.get(p.sku) ?? 0).toBeGreaterThanOrEqual(0);
    expect(stockRows(db, SUPPLIER_ID, NOW).some((r) => r.status !== "ok")).toBe(true);
    expect(db.purchaseOrders.some((p) => p.auto && p.status === "draft")).toBe(true);
  });

  it("has one customer, whose quote request goes to Cairn Campbell only", () => {
    expect(db.homeowners.map((h) => h.id)).toEqual(["h_1"]);
    expect(db.serviceRequests).toHaveLength(1);
    expect(db.serviceRequests[0]).toMatchObject({ homeownerId: "h_1", kind: "quote", status: "open" });
    expect(db.serviceRequests[0].offers.map((o) => o.rooferId)).toEqual([COMPACT_ROOFER]);
  });

  it("keeps a company's colour the same in both demos", () => {
    const full = seedDb(NOW);
    for (const o of db.orgs) expect(o.color).toBe(full.orgs.find((x) => x.id === o.id)!.color);
  });
});

describe("Demo 2 seed (the whole network)", () => {
  it("still has every supplier, roofing company and both sample homeowners", () => {
    const db = seedDb(NOW);
    expect(db.orgs.filter((o) => o.kind === "supplier")).toHaveLength(5);
    expect(db.orgs.filter((o) => o.kind === "roofer")).toHaveLength(20);
    expect(db.homeowners.map((h) => h.id)).toEqual(["h_1", "h_2"]);
  });
});
