import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import { earliestFreeDay, matchRoofers } from "./marketplace";

const NOW = Date.parse("2026-10-16T09:00:00Z");

describe("find a verified roofer", () => {
  const db = seedDb(NOW);
  it("lists only roofers with finished work, nearest/soonest first", () => {
    const m = matchRoofers(db, "Dumfries", "quote", NOW);
    expect(m.length).toBeGreaterThan(0);
    for (const r of m) expect(r.jobsDone).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < m.length; i++) expect(m[i].score).toBeGreaterThanOrEqual(m[i - 1].score);
  });
  it("emergencies rank by soonest free crew", () => {
    const m = matchRoofers(db, "Dumfries", "emergency", NOW);
    for (let i = 1; i < m.length; i++) expect(m[i].freeFrom >= m[i - 1].freeFrom).toBe(true);
  });
  it("finds a free day within three weeks", () => {
    const d = earliestFreeDay(db, "cairn", NOW, true);
    expect(d >= "2026-10-16" && d <= "2026-11-06").toBe(true);
  });
  it("seeds sample enquiries for the demo", () => {
    expect(db.serviceRequests.some((r) => r.offers.some((o) => o.rooferId === "cairn"))).toBe(true);
  });
});
