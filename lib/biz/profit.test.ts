import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import type { Db, Job } from "../types";
import { materialsCost } from "./common";
import { hireDays, jobProfit, LOW_MARGIN, profitAlerts } from "./profit";
import { mondayOf, shiftHours, ukTimeToIso } from "./clock";

const NOW = Date.parse("2026-10-08T12:00:00Z");

function bare(): { db: Db; job: Job } {
  const db = seedDb(NOW);
  const base = db.jobs.find((j) => j.status === "in_progress")!;
  const job: Job = { ...base, id: "jtest", quoteValue: 10_000, labourDaysQuoted: 2, crewIds: ["wA", "wB"], legacyLabourCost: undefined, photos: [] };
  db.jobs.push(job);
  db.workers.push(
    { id: "wA", rooferId: job.rooferId, name: "A", phone: "", kind: "employee", trade: "Roofer", dayRate: 200, cards: [], active: true },
    { id: "wB", rooferId: job.rooferId, name: "B", phone: "", kind: "employee", trade: "Labourer", dayRate: 120, cards: [], active: true },
  );
  return { db, job };
}

describe("job profit", () => {
  it("adds materials, labour (hours/8 × day rate), legacy labour and hire", () => {
    const { db, job } = bare();
    db.timesheets.push(
      { id: "t1", rooferId: job.rooferId, workerId: "wA", jobId: job.id, date: "2026-10-07", clockIn: "2026-10-07T07:00:00Z", clockOut: "2026-10-07T15:00:00Z" }, // 8h → £200
      { id: "t2", rooferId: job.rooferId, workerId: "wB", jobId: job.id, date: "2026-10-07", clockIn: "2026-10-07T07:00:00Z", clockOut: "2026-10-07T11:00:00Z" }, // 4h → £60
    );
    db.hires.push({ id: "h1", rooferId: job.rooferId, item: "Tower", company: "X", jobId: job.id, onHire: "2026-10-06", offHire: "2026-10-08", dailyRate: 50 }); // 6th–7th charged, off-hire day free → £100
    job.legacyLabourCost = 40; // ignored: the job has timesheets
    const p = jobProfit(db, job, NOW);
    expect(p.materials).toBe(0);
    expect(p.labour).toBeCloseTo(260);
    expect(p.labourHours).toBeCloseTo(12);
    expect(p.labourDays).toBeCloseTo(1.5);
    expect(p.labourDaysQuoted).toBe(4); // 2 days × crew of 2
    expect(p.hire).toBe(100);
    expect(p.costs).toBeCloseTo(360);
    expect(p.profit).toBeCloseTo(9640);
    expect(p.marginPct).toBeCloseTo(96.4);
    expect(p.flags).toEqual([]);
  });

  it("legacy labour counts only when the job has no timesheets", () => {
    const { db, job } = bare();
    job.legacyLabourCost = 1234;
    expect(jobProfit(db, job, NOW).labour).toBe(1234);
  });

  it("open hire runs to today; other roofers' timesheets and hires don't count", () => {
    const { db, job } = bare();
    db.hires.push({ id: "h2", rooferId: job.rooferId, item: "Picker", company: "X", jobId: job.id, onHire: "2026-10-01", dailyRate: 100 });
    db.hires.push({ id: "h3", rooferId: "someone-else", item: "Picker", company: "X", jobId: job.id, onHire: "2026-10-01", dailyRate: 100 });
    db.timesheets.push({ id: "tx", rooferId: "someone-else", workerId: "wA", jobId: job.id, date: "2026-10-07", clockIn: "2026-10-07T07:00:00Z", clockOut: "2026-10-07T15:00:00Z" });
    const p = jobProfit(db, job, NOW);
    expect(p.hire).toBe(800); // 1st–8th inclusive
    expect(p.labour).toBe(0);
  });

  it("flags low margin, losses, labour over budget and missing clock-outs", () => {
    const { db, job } = bare();
    job.quoteValue = 1000;
    for (const d of ["2026-10-05", "2026-10-06", "2026-10-07"]) for (const w of ["wA", "wB"]) db.timesheets.push({ id: `t${d}${w}`, rooferId: job.rooferId, workerId: w, jobId: job.id, date: d, clockIn: `${d}T07:00:00Z`, clockOut: `${d}T15:00:00Z` });
    db.timesheets.push({ id: "open", rooferId: job.rooferId, workerId: "wA", jobId: job.id, date: "2026-10-04", clockIn: "2026-10-04T07:00:00Z" });
    const p = jobProfit(db, job, NOW);
    expect(p.labourDays).toBe(6);
    expect(p.labour).toBe(960);
    expect(p.flags).toContain("labour_over");
    expect(p.flags).toContain("missing_clock_out");
    expect(p.flags).not.toContain("loss");
    expect(p.marginPct).toBeLessThan(LOW_MARGIN);
    expect(p.flags).toContain("low_margin");
    job.quoteValue = 500;
    expect(jobProfit(db, job, NOW).flags).toContain("loss");
    const alerts = profitAlerts(db, job.rooferId, NOW);
    expect(alerts.some((a) => a.href === `/r/jobs/${job.id}` && a.level === "warning")).toBe(true);
    expect(alerts.some((a) => a.href === "/r/timesheets")).toBe(true);
    expect(alerts[0].level).toBe("warning");
  });

  it("uses the shared materials cost and works across the whole seed", () => {
    const db = seedDb(NOW);
    for (const j of db.jobs) {
      const p = jobProfit(db, j, NOW);
      expect(p.materials).toBeCloseTo(materialsCost(db, j));
      expect(Number.isFinite(p.marginPct)).toBe(true);
      expect(p.costs).toBeCloseTo(p.materials + p.labour + p.hire);
    }
    for (const r of db.orgs.filter((o) => o.kind === "roofer")) for (const a of profitAlerts(db, r.id, NOW)) expect(a.href).toMatch(/^\/r\//);
  });
});

describe("clock helpers", () => {
  it("open shifts count today only, capped", () => {
    const t = { id: "x", rooferId: "r", workerId: "w", jobId: "j", date: "2026-10-08", clockIn: "2026-10-08T08:00:00Z" };
    expect(shiftHours(t, NOW)).toBe(4);
    expect(shiftHours({ ...t, date: "2026-10-07", clockIn: "2026-10-07T08:00:00Z" }, NOW)).toBe(0);
    expect(shiftHours({ ...t, clockOut: "2026-10-08T07:00:00Z" }, NOW)).toBe(0);
  });
  it("hire days: off-hire day free, open hire counts today, at least 1", () => {
    expect(hireDays("2026-10-08", "2026-10-08", NOW)).toBe(1);
    expect(hireDays("2026-10-01", "2026-10-05", NOW)).toBe(4);
    expect(hireDays("2026-10-01", undefined, NOW)).toBe(8);
  });
  it("weeks start Monday and UK times convert with BST/GMT", () => {
    expect(mondayOf("2026-10-08")).toBe("2026-10-05");
    expect(mondayOf("2026-10-11")).toBe("2026-10-05");
    expect(mondayOf("2026-10-05")).toBe("2026-10-05");
    expect(ukTimeToIso("2026-10-08", "08:00")).toBe("2026-10-08T07:00:00.000Z"); // BST
    expect(ukTimeToIso("2026-12-08", "08:00")).toBe("2026-12-08T08:00:00.000Z"); // GMT
    expect(ukTimeToIso("2026-12-08", "25:00")).toBeNull();
  });
});
