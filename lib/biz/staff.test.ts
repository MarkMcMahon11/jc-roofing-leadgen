import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import { ensureStaff, staffUserId } from "./staff";
import { tasksFor } from "../urgent";

const NOW = Date.parse("2026-10-17T10:00:00Z");

describe("named supplier teams", () => {
  it("every supplier has a manager, counter, two pickers and two drivers with real names, and it's safe to run twice", () => {
    const db = seedDb(NOW);
    const before = db.users.length;
    ensureStaff(db);
    expect(db.users.length).toBe(before);
    for (const s of db.orgs.filter((o) => o.kind === "supplier")) {
      const team = db.users.filter((u) => u.orgId === s.id);
      expect(team.filter((u) => u.role === "yard")).toHaveLength(2);
      expect(team.filter((u) => u.role === "driver")).toHaveLength(2);
      expect(team.some((u) => /Yard picker|Delivery driver|Counter staff|Yard manager/.test(u.name))).toBe(false);
    }
    const staff = db.users.filter((u) => db.orgs.find((o) => o.id === u.orgId)?.kind === "supplier");
    expect(new Set(staff.map((u) => u.name)).size).toBe(staff.length);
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
  const sup = db.orgs.find((o) => o.id === "healeys")!;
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
  Object.assign(o, { status: "dispatched", fulfilment: "delivery", driverId: staffUserId(sup.id, "driver"), roofReceived: { at: new Date(NOW).toISOString(), by: "jc-crew", name: "Morag Armstrong", allGood: true } });
  it("yard and manager get 'approve it as delivered' within 30 min; the driver no longer has to photo it", () => {
    const yard = tasksFor(db, u(staffUserId(sup.id, "yard")), sup).find((t) => t.key === `signoff|${o.id}`)!;
    expect(yard.dueAt).toBe(NOW + 30 * 60_000);
    expect(tasksFor(db, u(staffUserId(sup.id, "manager")), sup).some((t) => t.key === `signoff|${o.id}`)).toBe(true);
    expect(tasksFor(db, u(staffUserId(sup.id, "driver")), sup).some((t) => t.key.endsWith(`|${o.id}`))).toBe(false);
  });
});
