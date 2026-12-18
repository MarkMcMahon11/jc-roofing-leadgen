import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import type { Hire, Job } from "../types";
import { automateSafety, daysBetween, expiry, hireCost, hireDays, hireIdle, ramsOf, ramsUnsigned, safetyAlerts, scaffoldState, wtnMissing } from "./safety";

const NOW = Date.parse("2026-10-08T12:00:00Z");
const DAY = 86_400_000;
const job = (over: Partial<Job> = {}): Job => ({
  id: "jx", rooferId: "cairn", customerId: "c", ref: "T-1", title: "t", type: "reslate", status: "in_progress", address: "1 Main St", town: "Dumfries",
  quoteValue: 1, labourDaysQuoted: 1, days: 1, crewIds: [], createdAt: "2026-10-01T00:00:00Z", photos: [], notes: "", ...over,
});

describe("scaffold inspections", () => {
  it("is due 7 days after the last inspection, overdue after that", () => {
    const at = (last: string) => scaffoldState(job({ scaffold: { company: "S", erectedAt: "2026-09-20", lastInspection: last } }), NOW)!;
    expect(at("2026-10-03")).toMatchObject({ due: false, dueTomorrow: false, daysSince: 5 });
    expect(at("2026-10-02")).toMatchObject({ due: false, dueTomorrow: true });
    expect(at("2026-10-01")).toMatchObject({ due: true, overdue: false, nextDue: "2026-10-08" });
    expect(at("2026-09-29")).toMatchObject({ due: true, overdue: true, daysSince: 9 });
  });
  it("uses the erection date when never inspected, and stops once struck", () => {
    expect(scaffoldState(job({ scaffold: { company: "S", erectedAt: "2026-09-30" } }), NOW)!.overdue).toBe(true);
    expect(scaffoldState(job({ scaffold: { company: "S", erectedAt: "2026-09-01", struckAt: "2026-09-10" } }), NOW)!.due).toBe(false);
    expect(scaffoldState(job(), NOW)).toBeNull();
  });
});

describe("RAMS & paperwork", () => {
  it("falls back to the job type template and lists unsigned crew", () => {
    const j = job({ crewIds: ["a", "b"], rams: { signed: [{ workerId: "a", at: "x" }] } });
    expect(ramsOf(j).hazards).toContain("Working at height");
    expect(ramsUnsigned(j)).toEqual(["b"]);
  });
  it("flags a missing waste transfer note on finished jobs only", () => {
    expect(wtnMissing(job({ status: "complete", skip: { company: "S", size: "8" } }))).toBe(true);
    expect(wtnMissing(job({ status: "complete", skip: { company: "S", size: "8", wtnRef: "W1" } }))).toBe(false);
    expect(wtnMissing(job({ status: "in_progress", skip: { company: "S", size: "8" } }))).toBe(false);
  });
});

describe("expiry windows", () => {
  it("classifies expired / within window / fine", () => {
    expect(expiry("2026-10-03", NOW)).toEqual({ state: "expired", days: -5 });
    expect(expiry("2026-10-08", NOW).state).toBe("soon");
    expect(expiry("2026-11-07", NOW)).toEqual({ state: "soon", days: 30 });
    expect(expiry("2026-11-08", NOW).state).toBe("ok");
    expect(expiry("2026-10-23", NOW, 14).state).toBe("ok");
    expect(daysBetween("2026-10-25", "2026-10-26")).toBe(1); // across the clocks going back
  });
});

describe("plant hire", () => {
  it("costs days on hire × rate and flags idle hire on finished jobs", () => {
    const db = seedDb(NOW);
    const h: Hire = { id: "hx", rooferId: "cairn", item: "Tower", company: "P", onHire: "2026-10-01", dailyRate: 40 };
    expect(hireDays(h, NOW)).toBe(8); // still on hire: today counts
    expect(hireCost(h, NOW)).toBe(320);
    expect(hireCost({ ...h, onHire: "2026-10-08" }, NOW)).toBe(40);
    expect(hireCost({ ...h, offHire: "2026-10-04" }, NOW)).toBe(120);
    db.jobs.push(job({ id: "jdone", status: "complete", completedAt: new Date(NOW - 4 * DAY).toISOString() }));
    expect(hireIdle(db, { ...h, jobId: "jdone" }, NOW)).toEqual({ days: 4, perDay: 40, wasted: 160 });
    expect(hireIdle(db, { ...h, jobId: "jdone", offHire: "2026-10-05" }, NOW)).toBeNull();
    db.jobs.push(job({ id: "jlive" }));
    expect(hireIdle(db, { ...h, jobId: "jlive" }, NOW)).toBeNull();
    // the demo has a scaffold tower left on hire after its job finished
    expect(db.hires.some((x) => hireIdle(db, x, NOW))).toBe(true);
  });
});

describe("automation", () => {
  it("queues owner reminders once, and the dashboard shows alerts", () => {
    const db = seedDb(NOW);
    db.messages = []; // the demo seed already ran the automations once
    const before = db.messages.length;
    const n = automateSafety(db, NOW);
    expect(n).toBeGreaterThan(0);
    expect(db.messages.length).toBe(before + n);
    const mine = db.messages.slice(0, n);
    expect(mine.every((m) => m.to === "owner" && m.status === "queued" && m.ref)).toBe(true);
    for (const r of ["idle hire", "scaffold inspection", "card expiring", "subcontractor insurance"]) expect(mine.some((m) => m.reason.startsWith(r))).toBe(true);
    expect(automateSafety(db, NOW)).toBe(0);
    expect(db.messages.length).toBe(before + n);
    // a new due date the next week is a new reminder
    const alerts = safetyAlerts(db, "cairn", NOW);
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts[0].level).toBe("warning");
    expect(alerts.every((a) => a.href.startsWith("/r/"))).toBe(true);
  });
  it("only reminds each company about its own things", () => {
    const db = seedDb(NOW);
    automateSafety(db, NOW);
    for (const m of db.messages.filter((x) => x.reason === "idle hire")) expect(db.hires.find((h) => h.id === m.ref)?.rooferId).toBe(m.orgId);
  });
});
