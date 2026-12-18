import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import type { Db, Vehicle, Worker } from "../types";
import { costsBetween, fleetAlerts, licenceState, plusDays, plusMonths, seedFleet, vanDeadlines } from "./fleet";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const T = "2026-12-10";
const van = (over: Partial<Vehicle> = {}): Vehicle => ({
  id: "v1", rooferId: "cairn", reg: "SN70 XKR", make: "Ford", model: "Transit", kind: "Van", fuel: "Diesel", status: "in_use",
  mileage: 50_000, docs: { mot: plusDays(T, 200), tax: plusDays(T, 200), insurance: plusDays(T, 200) }, createdAt: "2026-01-01T00:00:00Z", ...over,
});
const empty = (): Db => ({ ...seedDb(NOW), vehicles: [], vanServices: [], fines: [], expenses: [] });

describe("van deadlines", () => {
  it("flags MOT, tax and insurance 30 days ahead and when run out", () => {
    const d = vanDeadlines(van({ docs: { mot: plusDays(T, -2), tax: plusDays(T, 20), insurance: plusDays(T, 90) } }), NOW);
    expect(d[0]).toMatchObject({ what: "MOT", e: { state: "expired" } });
    expect(d.find((x) => x.what === "Vehicle tax")?.e.state).toBe("soon");
    expect(d.find((x) => x.what === "Insurance")?.e.state).toBe("ok");
  });
  it("counts the service down in miles as well as by date", () => {
    expect(vanDeadlines(van({ nextServiceMiles: 50_600 }), NOW).find((x) => x.miles !== undefined)).toMatchObject({ miles: 600, e: { state: "soon" } });
    expect(vanDeadlines(van({ nextServiceMiles: 49_000 }), NOW).find((x) => x.miles !== undefined)?.e.state).toBe("expired");
  });
  it("only watches the MOT on a van that's off the road (SORN)", () => {
    expect(vanDeadlines(van({ status: "off_road", docs: { mot: plusDays(T, 100), tax: plusDays(T, -5), insurance: plusDays(T, -5) } }), NOW).map((x) => x.what)).toEqual(["MOT"]);
  });
});

describe("fleet alerts", () => {
  it("warns that a van with no MOT mustn't be driven, and gives notice before", () => {
    const db = empty();
    db.vehicles.push(van({ docs: { mot: plusDays(T, -1), tax: plusDays(T, 10), insurance: plusDays(T, 300) } }));
    const a = fleetAlerts(db, "cairn", NOW);
    expect(a[0]).toMatchObject({ level: "warning", href: "/r/vans/v1" });
    expect(a[0].text).toContain("mustn't be driven");
    expect(a.some((x) => x.level === "action" && x.text.includes("Vehicle tax"))).toBe(true);
  });
  it("reminds to name the driver and to pay a fine at the reduced rate", () => {
    const db = empty();
    db.vehicles.push(van());
    db.fines.push({ id: "f1", rooferId: "cairn", vehicleId: "v1", date: plusDays(T, -24), ref: "PCN1", type: "parking", description: "x", location: "", points: 0, amount: 70, nameBy: plusDays(T, 4), discountBy: plusDays(T, 2), status: "to_name" });
    const a = fleetAlerts(db, "cairn", NOW);
    expect(a.find((x) => x.text.includes("name the driver"))).toMatchObject({ level: "warning", href: "/r/fines" });
    expect(a.some((x) => x.text.includes("reduced amount"))).toBe(true);
    db.fines[0].status = "paid";
    expect(fleetAlerts(db, "cairn", NOW).filter((x) => x.href === "/r/fines")).toEqual([]);
  });
  it("checks drivers' licences: expiry, points and the 6-monthly DVLA check", () => {
    const w = (over: Partial<Worker>): Worker => ({ id: "w", rooferId: "cairn", name: "Al", phone: "", kind: "employee", trade: "Roofer", dayRate: 1, cards: [], active: true, drives: true, ...over });
    expect(licenceState(w({ drives: false }), NOW)).toBeNull();
    const fresh = licenceState(w({ licence: { expires: plusDays(T, 500), points: 3, checkedAt: plusDays(T, -30) } }), NOW)!;
    expect(fresh).toMatchObject({ expired: false, soon: false, points: 3, checkDue: false });
    expect(licenceState(w({ licence: { expires: plusDays(T, 500), checkedAt: plusDays(T, -200) } }), NOW)!.checkDue).toBe(true);
    const db = empty();
    db.workers = [w({ id: "w9", name: "Bo", licence: { expires: plusDays(T, -3), points: 9, checkedAt: plusDays(T, -10) } })];
    const a = fleetAlerts(db, "cairn", NOW).map((x) => x.text);
    expect(a.some((t) => t.includes("Bo: driving licence expired"))).toBe(true);
    expect(a.some((t) => t.includes("9 points"))).toBe(true);
  });
});

describe("running costs and the demo vans", () => {
  it("adds up by kind inside the dates", () => {
    const db = empty();
    const at = "2026-12-01T00:00:00Z";
    db.expenses.push(
      { id: "a", rooferId: "cairn", date: "2026-12-01", category: "fuel", amount: 100, description: "", by: "", at },
      { id: "b", rooferId: "cairn", date: "2026-12-05", category: "fuel", amount: 50, description: "", by: "", at },
      { id: "c", rooferId: "cairn", date: "2026-11-30", category: "insurance", amount: 300, description: "", by: "", at },
      { id: "d", rooferId: "other", date: "2026-12-02", category: "fuel", amount: 999, description: "", by: "", at },
    );
    const c = costsBetween(db, "cairn", "2026-12-01", "2026-12-31");
    expect(c.total).toBe(150);
    expect(c.byCat).toEqual([["fuel", 150]]);
  });
  it("moves months on without running past the month end", () => {
    expect(plusMonths("2026-01-15", 12)).toBe("2027-01-15");
    expect(plusDays("2026-12-30", 3)).toBe("2027-01-02");
  });
  it("gives Cairn Campbell sample vans, garage visits, fines and costs that hang together", () => {
    const db = empty();
    seedFleet(db, "cairn", NOW);
    expect(db.vehicles.length).toBe(4);
    const ids = new Set(db.vehicles.map((v) => v.id));
    expect(db.vanServices.every((s) => ids.has(s.vehicleId))).toBe(true);
    expect(db.fines.every((f) => ids.has(f.vehicleId))).toBe(true);
    // every finished garage visit and the paid fine has its cost line
    for (const s of db.vanServices.filter((x) => x.status === "done")) expect(db.expenses.some((e) => e.id === s.expenseId)).toBe(true);
    expect(fleetAlerts(db, "cairn", NOW).length).toBeGreaterThan(2);
  });
});
