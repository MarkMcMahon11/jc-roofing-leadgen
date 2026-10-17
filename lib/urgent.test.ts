import { describe, expect, it } from "vitest";
import { seedDb } from "./seed";
import { liveTasks, tasksFor, ukAt } from "./urgent";

describe("ukAt", () => {
  it("is BST-aware in summer and GMT in winter", () => {
    expect(new Date(ukAt("2026-07-01", "08:30")).toISOString()).toBe("2026-07-01T07:30:00.000Z");
    expect(new Date(ukAt("2026-12-01", "08:30")).toISOString()).toBe("2026-12-01T08:30:00.000Z");
    expect(new Date(ukAt("2026-10-25", "07:30")).toISOString()).toBe("2026-10-25T07:30:00.000Z"); // clocks went back at 02:00
    expect(new Date(ukAt("2026-07-01", "23:30")).toISOString()).toBe("2026-07-01T22:30:00.000Z"); // late evening in summer stays on the same day
    expect(new Date(ukAt("2026-07-01", "00:30")).toISOString()).toBe("2026-06-30T23:30:00.000Z");
  });
});

describe("tasks and deadlines", () => {
  const now = Date.parse("2026-10-17T10:00:00Z");
  const db = seedDb(now);
  const sup = db.orgs.find((o) => o.kind === "supplier")!;
  const roofer = db.orgs.find((o) => o.kind === "roofer")!;
  const userOf = (orgId: string, role: string) => db.users.find((u) => u.orgId === orgId && u.role === role)!;

  it("a new order is late 30 min after it's placed, for manager and counter only", () => {
    const o = db.orders.find((x) => x.supplierId === sup.id)!;
    o.status = "submitted";
    const t = tasksFor(db, userOf(sup.id, "manager"), sup).find((x) => x.key === `accept|${o.id}`)!;
    expect(t.dueAt).toBe(Date.parse(o.createdAt) + 30 * 60_000);
    const driver = db.users.find((u) => u.orgId === sup.id && u.role === "driver");
    if (driver) expect(tasksFor(db, driver, sup).some((x) => x.key === `accept|${o.id}`)).toBe(false);
  });

  it("picking for a morning delivery must be done by 08:30 UK time, and guards the page", () => {
    const o = db.orders.find((x) => x.supplierId === sup.id)!;
    Object.assign(o, { status: "picking", window: "am", neededBy: "2026-10-17", fulfilment: "delivery" });
    const t = tasksFor(db, userOf(sup.id, "manager"), sup).find((x) => x.key === `ready|${o.id}`)!;
    expect(new Date(t.dueAt!).toISOString()).toBe("2026-10-17T07:30:00.000Z");
    expect(t.guard).toBe(true);
  });

  it("finished orders are not tasks", () => {
    const o = db.orders.find((x) => x.supplierId === sup.id)!;
    o.status = "delivered"; o.issue = undefined;
    expect(tasksFor(db, userOf(sup.id, "manager"), sup).some((x) => x.key.endsWith(`|${o.id}`))).toBe(false);
  });

  it("an emergency enquiry is late after 15 minutes and drops off once it lapses", () => {
    const owner = userOf(roofer.id, "owner");
    db.serviceRequests.push({ id: "sr-t", token: "t", homeownerId: "h", kind: "emergency", jobType: "repair", town: "Dumfries", address: "1 A St", description: "", createdAt: new Date(now - 20 * 60_000).toISOString(), status: "open", offers: [{ rooferId: roofer.id, status: "sent" }], timeline: [] });
    const t = liveTasks(db, owner, roofer, now).find((x) => x.key === "enq|sr-t")!;
    expect(t.dueAt).toBe(now - 5 * 60_000);
    expect(liveTasks(db, owner, roofer, now + 3 * 3_600_000).some((x) => x.key === "enq|sr-t")).toBe(false);
  });
});
