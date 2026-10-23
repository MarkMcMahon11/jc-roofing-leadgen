import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import type { Db, Job, Timesheet } from "../types";
import { autoJob, hoursWatch, myHours, myHoursCsv, payFor, taxYearStart } from "./hours";
import { tasksFor, liveTasks } from "../urgent";

const NOW = Date.parse("2026-10-23T12:00:00Z"); // Fri 23 Oct 2026, 13:00 UK (BST)

function bare(): { db: Db; job: Job } {
  const db = seedDb(NOW);
  const base = db.jobs.find((j) => j.status === "in_progress")!;
  db.timesheets = [];
  const job: Job = { ...base, id: "jtest", ref: "T-1", status: "in_progress", crewIds: ["wA"], photos: [] };
  db.jobs = db.jobs.map((j) => (j.rooferId === base.rooferId ? { ...j, crewIds: j.crewIds.filter((w) => w !== "wA") } : j));
  db.jobs.push(job);
  db.workers.push(
    { id: "wA", rooferId: job.rooferId, name: "Ann Hay", phone: "", kind: "employee", trade: "Roofer", dayRate: 200, cards: [], active: true },
    { id: "wS", rooferId: job.rooferId, name: "Sam Sub", phone: "", kind: "subcontractor", trade: "Roofer", dayRate: 160, cards: [], active: true, cis: { status: "net20", utr: "1" } },
  );
  return { db, job };
}
const shift = (id: string, workerId: string, jobId: string, date: string, inZ: string, outZ?: string, extra: Partial<Timesheet> = {}): Timesheet =>
  ({ id, rooferId: "", workerId, jobId, date, clockIn: `${date}T${inZ}:00Z`, ...(outZ ? { clockOut: `${date}T${outZ}:00Z` } : {}), ...extra });

describe("hours assistant", () => {
  it("pay = hours ÷ 8 × day rate; UK tax year starts 6 April", () => {
    expect(payFor({ dayRate: 200 }, 8)).toBe(200);
    expect(payFor({ dayRate: 200 }, 4.5)).toBe(112.5);
    expect(taxYearStart("2026-10-23")).toBe("2026-04-06");
    expect(taxYearStart("2026-04-05")).toBe("2025-04-06");
    expect(taxYearStart("2026-04-06")).toBe("2026-04-06");
  });

  it("organises today / week / month / tax year, with an open shift counting up to now", () => {
    const { db, job } = bare();
    const r = job.rooferId;
    db.timesheets.push(
      { ...shift("t1", "wA", job.id, "2026-10-19", "07:00", "15:00"), rooferId: r }, // Mon 8h
      { ...shift("t2", "wA", job.id, "2026-10-12", "07:00", "11:00"), rooferId: r }, // last week 4h
      { ...shift("t3", "wA", job.id, "2026-09-30", "07:00", "15:00"), rooferId: r }, // last month 8h
      { ...shift("t4", "wA", job.id, "2026-10-23", "08:00"), rooferId: r }, // today, open since 09:00 UK → 4h by 13:00
    );
    const h = myHours(db, r, "wA", NOW)!;
    expect(h.open?.id).toBe("t4");
    expect(h.today.hours).toBe(4);
    expect(h.week.hours).toBe(12);
    expect(h.week.pay).toBe(300);
    expect(h.week.days).toBe(2);
    expect(h.lastWeek.hours).toBe(4);
    expect(h.month.hours).toBe(16); // 12 + 4 (Oct only)
    expect(h.taxYear.hours).toBe(24);
    expect(h.taxYear.pay).toBe(600);
    expect(h.cis).toBeUndefined(); // employees: no CIS
  });

  it("subcontractors see the CIS held back; forgotten clock-outs count 0 until fixed", () => {
    const { db, job } = bare();
    const r = job.rooferId;
    db.timesheets.push({ ...shift("s1", "wS", job.id, "2026-10-20", "07:00", "15:00"), rooferId: r }, { ...shift("s2", "wS", job.id, "2026-10-21", "07:00"), rooferId: r });
    const h = myHours(db, r, "wS", NOW)!;
    expect(h.week.hours).toBe(8);
    expect(h.cis).toEqual({ rate: 0.2, deductedYear: 32, netYear: 128 });
    expect(h.forgotten.map((t) => t.id)).toEqual(["s2"]);
  });

  it("one-tap job only when the worker is named on exactly one live job today", () => {
    const { db, job } = bare();
    expect(autoJob(db, job.rooferId, "wA", NOW)?.id).toBe("jtest");
    db.jobs.push({ ...job, id: "j2", ref: "T-2" });
    expect(autoJob(db, job.rooferId, "wA", NOW)).toBeNull();
  });

  it("flags forgotten clock-outs, waiting finish times, long weeks, no day off, short rest and wrong job", () => {
    const { db, job } = bare();
    const r = job.rooferId;
    const other = db.jobs.find((j) => j.rooferId === r && j.id !== job.id && j.crewIds.length)!;
    db.timesheets.push(
      { ...shift("f1", "wA", job.id, "2026-10-17", "07:00"), rooferId: r },
      { ...shift("f2", "wA", job.id, "2026-10-16", "07:00", undefined, { ask: { out: "2026-10-16T15:30:00Z", at: "", by: "" } }), rooferId: r },
      ...["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22"].map((d, i) => ({ ...shift(`w${i}`, "wS", job.id, d, "06:00", "19:00"), rooferId: r })), // 13h × 4 = 52h
      { ...shift("w9", "wS", other.id, "2026-10-23", "05:00", "11:00"), rooferId: r }, // rest 10h after 19:00 (20:00 UK) → 06:00 UK
    );
    const f = hoursWatch(db, r, NOW);
    const keys = f.map((x) => x.key.split("|")[0]);
    expect(keys).toContain("forgot");
    expect(f.find((x) => x.key === "ask|f2")?.level).toBe("action");
    expect(keys).toContain("week");
    expect(keys).toContain("rest");
    expect(keys).toContain("long");
    expect(keys).toContain("offjob");
    expect(f.findIndex((x) => x.level === "info")).toBeGreaterThan(f.findIndex((x) => x.level === "warning"));
  });

  it("the worker gets a clock-out reminder that goes late at 7pm UK; a waiting finish time stops it", () => {
    const { db, job } = bare();
    const org = db.orgs.find((o) => o.id === job.rooferId)!;
    const me = { id: "uA", orgId: org.id, name: "Ann Hay", role: "crew" as const, workerId: "wA" };
    db.timesheets.push({ ...shift("o1", "wA", job.id, "2026-10-23", "11:00"), rooferId: org.id });
    const t = tasksFor(db, me, org).find((x) => x.key === "clockout|o1")!;
    expect(new Date(t.dueAt!).toISOString()).toBe("2026-10-23T18:00:00.000Z"); // 19:00 BST
    db.timesheets[0].ask = { out: "2026-10-23T16:00:00Z", at: "", by: "" };
    expect(liveTasks(db, me, org, NOW).some((x) => x.key === "clockout|o1")).toBe(false);
  });

  it("the CSV is the worker's own, with pay and office changes, and is formula-safe", () => {
    const { db, job } = bare();
    db.timesheets.push({ ...shift("c1", "wA", job.id, "2026-10-19", "07:00", "15:00", { changes: [{ at: "", by: "", what: "=HYPERLINK(1)" }] }), rooferId: job.rooferId });
    const csv = myHoursCsv(db, job.rooferId, "wA", NOW);
    expect(csv.split("\n")[1]).toContain("8.00,200.00");
    expect(csv).toContain(`"'=HYPERLINK(1)"`);
    expect(myHoursCsv(db, "someone-else", "wA", NOW)).toBe("");
  });
});
