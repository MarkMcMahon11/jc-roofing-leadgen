import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import { holdReasons, HOLD_OVER, placeOrHold } from "./order-create";
import { moneyWatch } from "./moneywatch";

const NOW = Date.parse("2026-10-22T10:00:00Z");
const nowIso = new Date(NOW).toISOString();

describe("staff orders wait for the owner when big or a likely repeat", () => {
  const db = seedDb(NOW);
  const cairn = db.orgs.find((o) => o.id === "cairn")!;
  const sup = db.orgs.find((o) => o.id === "healeys")!;
  const owner = db.users.find((u) => u.orgId === "cairn" && u.role === "owner")!;
  const office = db.users.find((u) => u.orgId === "cairn" && u.role === "office")!;
  const p = db.products.filter((x) => x.supplierId === sup.id && x.active).sort((a, b) => b.price - a.price)[0];
  const big = { rooferId: "cairn", channel: "app" as const, jobRef: "CC-1 Test", siteAddress: "1 New Street, Dumfries", fulfilment: "delivery" as const, neededBy: "2026-10-23", window: "am" as const, notes: "", lines: [{ sku: p.sku, qty: Math.ceil((HOLD_OVER + 1) / p.price) }] };
  const small = { ...big, siteAddress: "2 Other Road, Dumfries", lines: [{ sku: p.sku, qty: 1 }] };

  it("office placing a big order is held; the owner placing the same is not", () => {
    expect(holdReasons(db, office, cairn, sup, big, NOW).reasons[0]).toMatch(/^Over £1,500/);
    expect(holdReasons(db, owner, cairn, sup, big, NOW).reasons).toEqual([]);
    expect(holdReasons(db, office, cairn, sup, small, NOW).reasons).toEqual([]);
  });
  it("a held order doesn't reach the supplier and shows in the owner's Money watch", () => {
    const before = db.orders.length;
    const r = placeOrHold(db, office, cairn, sup, big, nowIso);
    expect(r.held).toBe(true);
    expect(db.orders.length).toBe(before);
    expect(moneyWatch(db, cairn, NOW).some((f) => f.kind === "held" && f.heldId === r.id)).toBe(true);
  });
  it("the same items to the same site again within 2 days is flagged as a likely repeat", () => {
    placeOrHold(db, owner, cairn, sup, small, nowIso);
    expect(holdReasons(db, office, cairn, sup, small, NOW + 3_600_000).reasons.join()).toMatch(/repeat/);
  });
});

describe("findings", () => {
  it("a delivery that arrived short shows the credit due, and drops off once verified", () => {
    const db = seedDb(NOW);
    const cairn = db.orgs.find((o) => o.id === "cairn")!;
    const o = db.orders.find((x) => x.rooferId === "cairn")!;
    Object.assign(o, { status: "delivered", receipt: { at: nowIso, by: "x", allGood: false } });
    o.lines.forEach((l) => { l.picked = undefined; l.sub = undefined; l.received = l.qty; });
    o.lines[0].received = o.lines[0].qty - 1;
    const f = moneyWatch(db, cairn, NOW).find((x) => x.key === `short|${o.id}`)!;
    expect(f.amount).toBeGreaterThan(0);
    db.moneyChecks.push({ key: f.key, orgId: "cairn", verdict: "ok", by: "x", at: nowIso });
    expect(moneyWatch(db, cairn, NOW).some((x) => x.key === f.key)).toBe(false);
  });
  it("supplier: big stock write-offs need the manager's check", () => {
    const db = seedDb(NOW);
    const sup = db.orgs.find((o) => o.id === "healeys")!;
    const p = db.products.find((x) => x.supplierId === sup.id && x.price >= 20)!;
    db.movements.push({ id: "m-w", at: nowIso, supplierId: sup.id, sku: p.sku, qty: -Math.ceil(150 / p.price), kind: "adjust", by: "h-yard", note: "damaged" });
    expect(moneyWatch(db, sup, NOW).some((x) => x.key === "writeoff|m-w")).toBe(true);
  });
});

describe("repeat detection (fixed)", () => {
  const db = seedDb(NOW);
  const cairn = db.orgs.find((o) => o.id === "cairn")!;
  const sup = db.orgs.find((o) => o.id === "healeys")!;
  const office = db.users.find((u) => u.orgId === "cairn" && u.role === "office")!;
  const p = db.products.find((x) => x.supplierId === sup.id && x.active && x.price < 5)!;
  const collect = { rooferId: "cairn", channel: "app" as const, jobRef: "Collect", siteAddress: "", fulfilment: "collect" as const, neededBy: "2026-10-23", window: "am" as const, notes: "", lines: [{ sku: p.sku, qty: 1 }] };
  it("two collections of the same item aren't flagged as repeats", () => {
    placeOrHold(db, db.users.find((u) => u.id === "cairn-owner")!, cairn, sup, collect, nowIso);
    expect(holdReasons(db, office, cairn, sup, collect, NOW).reasons).toEqual([]);
  });
  it("the same big order twice: the second says the first is already waiting", () => {
    const big = { ...collect, fulfilment: "delivery" as const, siteAddress: "9 Hold Lane, Annan", jobRef: "X", lines: [{ sku: p.sku, qty: Math.ceil(1600 / p.price) }] };
    placeOrHold(db, office, cairn, sup, big, nowIso);
    expect(holdReasons(db, office, cairn, sup, big, NOW).reasons.join()).toMatch(/already waiting for your OK/);
  });
});
