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

describe("emergency call-out reminders", () => {
  const now = Date.parse("2026-10-17T14:00:00Z");
  const db = seedDb(now);
  const roofer = db.orgs.find((o) => o.kind === "roofer")!;
  const crew = db.users.find((u) => u.orgId === roofer.id && u.role === "crew") ?? db.users.find((u) => u.orgId === roofer.id)!;
  const visit = new Date(now - 60 * 60_000).toISOString();
  db.serviceRequests.push({ id: "sr-e", token: "e", homeownerId: "h", kind: "emergency", jobType: "repair", town: "Dumfries", address: "1 A St", description: "", createdAt: new Date(now - 2 * 3_600_000).toISOString(), status: "accepted", offers: [{ rooferId: roofer.id, status: "accepted", jobId: "j-e", visitAt: visit }], timeline: [] });
  db.jobs.push({ id: "j-e", rooferId: roofer.id, customerId: "c", ref: "CC-999", title: "Roof repair", type: "repair", status: "booked", address: "1 A St", town: "Dumfries", quoteValue: 0, labourDaysQuoted: 1, days: 1, crewIds: [], createdAt: visit, photos: [], requestId: "sr-e", notes: "" });
  const keys = () => tasksFor(db, crew, roofer).filter((t) => t.key.endsWith("|j-e")).map((t) => t.key.split("|")[0]);

  it("asks the crew to tap arrived 30 min after the expected time, then to mark it made safe within 4 hours", () => {
    const t = tasksFor(db, crew, roofer).find((x) => x.key === "arrive|j-e")!;
    expect(t.dueAt).toBe(Date.parse(visit) + 30 * 60_000);
    db.jobs.find((j) => j.id === "j-e")!.callout = { arrivedAt: new Date(now - 30 * 60_000).toISOString() };
    expect(keys()).toEqual(["safe"]);
  });
  it("stops once made safe, and the office is chased if the homeowner says it's still not right", () => {
    const j = db.jobs.find((x) => x.id === "j-e")!;
    j.callout = { ...j.callout, madeSafeAt: new Date(now).toISOString(), note: "Refixed slates" };
    expect(keys()).toEqual([]);
    j.callout.homeownerIssue = { at: new Date(now).toISOString(), text: "Still dripping" };
    const owner = db.users.find((u) => u.orgId === roofer.id && u.role === "owner")!;
    expect(tasksFor(db, owner, roofer).some((x) => x.key === "callissue|j-e")).toBe(true);
  });
});

describe("crew named on an emergency get it, the owner only if they don't act", () => {
  const now = Date.parse("2026-10-17T14:00:00Z");
  const db = seedDb(now);
  const roofer = db.orgs.find((o) => o.id === "cairn")!;
  const crewUser = db.users.find((u) => u.orgId === "cairn" && u.role === "crew")!;
  crewUser.workerId ??= db.workers.find((w) => w.rooferId === "cairn")!.id;
  const owner = db.users.find((u) => u.orgId === "cairn" && u.role === "owner")!;
  const visit = new Date(now - 10 * 60_000).toISOString();
  db.serviceRequests.push({ id: "sr-c", token: "c", homeownerId: "h", kind: "emergency", jobType: "repair", town: "Dumfries", address: "1 A St", description: "", createdAt: visit, status: "accepted", offers: [{ rooferId: "cairn", status: "accepted", jobId: "j-c", visitAt: visit }], timeline: [] });
  db.jobs.push({ id: "j-c", rooferId: "cairn", customerId: "c", ref: "CC-998", title: "Roof repair", type: "repair", status: "booked", address: "1 A St", town: "Dumfries", quoteValue: 0, labourDaysQuoted: 1, days: 1, crewIds: [crewUser.workerId!], createdAt: visit, photos: [], notes: "" });
  it("squad leader gets 'arrived' on time; the owner gets it as an escalation an hour later", () => {
    const c = tasksFor(db, crewUser, roofer).find((t) => t.key === "arrive|j-c")!;
    const o = tasksFor(db, owner, roofer).find((t) => t.key === "arrive|j-c")!;
    expect(c.escalation).toBeFalsy();
    expect(o.escalation).toBe(true);
    expect(o.dueAt! - c.dueAt!).toBe(60 * 60_000);
  });
});
