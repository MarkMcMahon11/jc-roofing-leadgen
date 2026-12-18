import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import { applyRealTeams, ensureStaff, hasHistory, staffUserId } from "./staff";
import { tasksFor } from "../urgent";

const NOW = Date.parse("2026-10-17T10:00:00Z");

describe("named supplier teams", () => {
  it("every demo supplier has a manager, counter, two pickers and two drivers with real names, and it's safe to run twice", () => {
    const db = seedDb(NOW);
    const before = db.users.length;
    ensureStaff(db);
    expect(db.users.length).toBe(before);
    for (const s of db.orgs.filter((o) => o.kind === "supplier" && o.id !== "healeys")) {
      const team = db.users.filter((u) => u.orgId === s.id);
      expect(team.filter((u) => u.role === "yard")).toHaveLength(2);
      expect(team.filter((u) => u.role === "driver")).toHaveLength(2);
      expect(team.some((u) => /Yard picker|Delivery driver|Counter staff|Yard manager/.test(u.name))).toBe(false);
    }
    const staff = db.users.filter((u) => db.orgs.find((o) => o.id === u.orgId)?.kind === "supplier");
    expect(new Set(staff.map((u) => u.name)).size).toBe(staff.length);
  });
  it("Healeys has exactly its own four people, in both demos", () => {
    for (const db of [seedDb(NOW), seedDb(NOW, { compact: true })]) {
      const team = db.users.filter((u) => u.orgId === "healeys").map((u) => [u.id, u.name, u.role]);
      expect(team).toEqual([["h-manager", "Chris", "manager"], ["h-counter", "Josh", "counter"], ["h-yard", "Leroy", "yard"], ["h-driver", "Rab", "driver"]]);
      const ids = new Set(db.users.map((u) => u.id));
      for (const o of db.orders.filter((x) => x.supplierId === "healeys")) {
        for (const who of [o.pickerId, o.driverId, ...o.events.map((e) => e.by)]) if (who) expect(ids.has(who)).toBe(true);
      }
    }
  });
  it("data saved before (with a second Healeys picker and driver) is folded into Leroy and Rab", () => {
    const db = seedDb(NOW);
    db.users.push({ id: "h-yard2", orgId: "healeys", name: "Dougie Hyslop", role: "yard" }, { id: "h-driver2", orgId: "healeys", name: "Neil Bryce", role: "driver" });
    for (const u of db.users.filter((x) => x.orgId === "healeys")) u.name = "Someone else";
    const o = db.orders.find((x) => x.supplierId === "healeys")!;
    Object.assign(o, { pickerId: "h-yard2", driverId: "h-driver2" });
    o.events.push({ at: new Date(NOW).toISOString(), by: "h-driver2", kind: "dispatched", text: "Out for delivery" });
    db.movements.push({ id: "m-old", at: new Date(NOW).toISOString(), supplierId: "healeys", sku: "CM-25", qty: -1, kind: "dispatch", by: "h-yard2" });
    applyRealTeams(db);
    applyRealTeams(db); // safe to run on every read
    expect(db.users.filter((u) => u.orgId === "healeys").map((u) => u.name)).toEqual(["Chris", "Josh", "Leroy", "Rab"]);
    expect([o.pickerId, o.driverId, o.events.at(-1)!.by]).toEqual(["h-yard", "h-driver", "h-driver"]);
    expect(db.movements.find((m) => m.id === "m-old")!.by).toBe("h-yard");
  });
  it("only someone with no work on record can be taken off the team", () => {
    const db = seedDb(NOW, { compact: true });
    for (const id of ["h-counter", "h-yard", "h-driver"]) expect(hasHistory(db, id)).toBe(true);
    db.users.push({ id: "staff-new", orgId: "healeys", name: "New Starter", role: "yard" });
    expect(hasHistory(db, "staff-new")).toBe(false);
    db.orders.find((o) => o.supplierId === "healeys" && o.status === "accepted")!.pickerId = "staff-new";
    expect(hasHistory(db, "staff-new")).toBe(true);
  });
  it("renames an old generic account in place (same id, so history stays linked)", () => {
    const db = seedDb(NOW);
    const u = db.users.find((x) => x.id === "h-driver")!;
    u.name = "Delivery driver";
    ensureStaff(db);
    expect(db.users.find((x) => x.id === "h-driver")!.name).not.toBe("Delivery driver");
  });
});

describe("tasks go to the person named on the order", () => {
  const db = seedDb(NOW);
  const sup = db.orgs.find((o) => o.id === "nithside")!; // a demo yard with two pickers (Healeys has one: Leroy)
  const u = (id: string) => db.users.find((x) => x.id === id)!;
  const o = db.orders.find((x) => x.supplierId === sup.id)!;
  Object.assign(o, { status: "accepted", neededBy: "2026-10-17", window: "am", fulfilment: "delivery", pickerId: staffUserId(sup.id, "yard2") });
  it("only the named picker gets it; the other picker doesn't; the manager gets it an hour later", () => {
    const mine = tasksFor(db, u(staffUserId(sup.id, "yard2")), sup).find((t) => t.key === `pick|${o.id}`);
    expect(mine).toBeTruthy();
    expect(tasksFor(db, u(staffUserId(sup.id, "yard")), sup).some((t) => t.key === `pick|${o.id}`)).toBe(false);
    const boss = tasksFor(db, u(staffUserId(sup.id, "manager")), sup).find((t) => t.key === `pick|${o.id}`)!;
    expect(boss.dueAt! - mine!.dueAt!).toBe(60 * 60_000);
    expect(boss.escalation).toBe(true);
  });
});

describe("roofer received it on site", () => {
  const db = seedDb(NOW);
  const sup = db.orgs.find((o) => o.id === "healeys")!;
  const u = (id: string) => db.users.find((x) => x.id === id)!;
  const o = db.orders.find((x) => x.supplierId === sup.id)!;
  Object.assign(o, { status: "dispatched", fulfilment: "delivery", driverId: staffUserId(sup.id, "driver"), roofReceived: { at: new Date(NOW).toISOString(), by: "cairn-crew", name: "Morag Armstrong", allGood: true } });
  it("yard and manager get 'approve it as delivered' within 30 min; the driver no longer has to photo it", () => {
    const yard = tasksFor(db, u(staffUserId(sup.id, "yard")), sup).find((t) => t.key === `signoff|${o.id}`)!;
    expect(yard.dueAt).toBe(NOW + 30 * 60_000);
    expect(tasksFor(db, u(staffUserId(sup.id, "manager")), sup).some((t) => t.key === `signoff|${o.id}`)).toBe(true);
    expect(tasksFor(db, u(staffUserId(sup.id, "driver")), sup).some((t) => t.key.endsWith(`|${o.id}`))).toBe(false);
  });
});
