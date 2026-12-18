import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import { automateCrewDay, crewDayLines } from "./crewday";
import { ymd } from "../format";

const NOW = Date.parse("2026-12-10T06:30:00Z");

describe("morning texts", () => {
  it("only goes out for companies that switched it on, once a day", () => {
    const db = seedDb(NOW);
    const before = db.messages.length;
    expect(automateCrewDay(db, NOW)).toBe(0);
    const cairn = db.orgs.find((o) => o.id === "cairn")!;
    cairn.crewDayTexts = true;
    const n = automateCrewDay(db, NOW);
    expect(n).toBeGreaterThan(1);
    expect(automateCrewDay(db, NOW)).toBe(0); // second run the same day: nothing new
    const sent = db.messages.slice(0, db.messages.length - before);
    expect(sent.some((m) => m.to === "owner" && m.reason.startsWith("owner briefing"))).toBe(true);
    expect(sent.filter((m) => m.reason.startsWith("crew day")).every((m) => m.body.startsWith("Morning "))).toBe(true);
  });
  it("lists today's job with its day number, and tomorrow's new start", () => {
    const db = seedDb(NOW);
    const cairn = db.orgs.find((o) => o.id === "cairn")!;
    const today = ymd(NOW);
    const job = db.jobs.find((j) => j.rooferId === "cairn" && j.status === "in_progress" && j.crewIds.length && j.days > 1)!;
    job.startDate = ymd(NOW - 86_400_000);
    const w = job.crewIds[0];
    const l = crewDayLines(db, cairn, w, NOW);
    expect(l.today.some((t) => t.startsWith(job.ref) && t.includes(`(day 2 of ${job.days})`))).toBe(true);
    const next = db.jobs.find((j) => j.rooferId === "cairn" && j.status === "booked")!;
    next.crewIds = [w]; next.startDate = ymd(NOW + 86_400_000);
    expect(crewDayLines(db, cairn, w, NOW).tomorrow.some((t) => t.startsWith(next.ref))).toBe(true);
    expect(today).toBe("2026-12-10");
  });
});
