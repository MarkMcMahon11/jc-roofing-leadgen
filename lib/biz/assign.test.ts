import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import { assignCrew, clashesFor } from "./assign";

const NOW = Date.parse("2026-10-08T12:00:00Z");
describe("crew assignment", () => {
  it("tells people added and removed, on WhatsApp and in their own account", () => {
    const db = seedDb(NOW);
    db.messages = [];
    const job = db.jobs.find((j) => j.rooferId === "cairn" && j.status === "booked" && j.crewIds.length >= 2)!;
    const lead = db.users.find((u) => u.id === "cairn-crew")!;
    const others = db.workers.filter((w) => w.rooferId === "cairn" && !job.crewIds.includes(w.id));
    const keep = job.crewIds.filter((w) => w !== lead.workerId).slice(0, 1);
    job.crewIds = [...keep, others[0].id];
    const r = assignCrew(db, job, [...keep, lead.workerId!], new Date(NOW).toISOString(), "Cairn Campbell");
    expect(r.added).toEqual([lead.workerId]);
    expect(r.removed).toEqual([others[0].id]);
    expect(db.messages.some((m) => m.reason === "crew assigned" && m.ref === job.id)).toBe(true);
    expect(db.messages.some((m) => m.reason === "crew removed")).toBe(true);
    expect(db.notifications.some((n) => n.userId === lead.id && n.href === `/r/jobs/${job.id}`)).toBe(true);
  });
  it("flags crew already on another job the same day", () => {
    const db = seedDb(NOW);
    const [a, b] = db.jobs.filter((j) => j.rooferId === "cairn" && j.status === "booked");
    b.startDate = a.startDate;
    a.crewIds = [db.workers.find((w) => w.rooferId === "cairn")!.id];
    expect(clashesFor(db, b).has(a.crewIds[0])).toBe(true);
  });
});
