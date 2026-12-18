import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { seedDb } from "../seed";
import { rooferPhases, type HomeLive } from "./hometrack";
import type { ServiceRequest } from "../types";

const NOW = Date.parse("2026-10-17T14:00:00Z");
const current = (ph: ReturnType<typeof rooferPhases>, t: number) => [...ph].reverse().find((p) => p.from <= t)!;

describe("homeowner's live roofer status", () => {
  const db = seedDb(NOW);
  const w = db.workers.find((x) => x.rooferId === "cairn")!;
  const visit = new Date(NOW + 60 * 60_000).toISOString(); // expected 15:00Z
  const offer = { rooferId: "cairn", status: "accepted" as const, jobId: "j-live", visitAt: visit };
  const req: ServiceRequest = { id: "sr-l", token: "l", homeownerId: "h", kind: "emergency", jobType: "repair", town: "Dumfries", address: "1 A St", description: "", createdAt: new Date(NOW).toISOString(), status: "accepted", offers: [offer], timeline: [] };
  db.serviceRequests.push(req);
  db.jobs.push({ id: "j-live", rooferId: "cairn", customerId: "c", ref: "CC-997", title: "Roof repair", type: "repair", status: "booked", address: "1 A St", town: "Dumfries", quoteValue: 0, labourDaysQuoted: 1, days: 1, crewIds: [w.id], createdAt: req.createdAt, photos: [], notes: "" });
  const live: HomeLive = { home: [0, 0], deliveries: [], booked: [], crews: [{ id: "j-live", roofer: "Cairn Campbell", color: "#c00", phone: "", reason: "Emergency call-out", from: [0, 0], fromTown: "Dumfries", home: [0, 0], route: [], miles: 10, minutes: 20, arriveAt: Date.parse(visit) }] };

  it("coming out → on the way when the crew sets off (arrival minus drive time) → on site → made safe", () => {
    let ph = rooferPhases(db, req, offer, live);
    expect(current(ph, NOW).text).toMatch(/^Coming out/);
    expect(current(ph, Date.parse(visit) - 10 * 60_000).text).toMatch(new RegExp(`^On the way — ${w.name.split(" ")[0]}`));
    const job = db.jobs.find((j) => j.id === "j-live")!;
    job.callout = { arrivedAt: visit };
    ph = rooferPhases(db, req, offer, live);
    expect(current(ph, Date.parse(visit) + 60_000).text).toMatch(/^On site since/);
    job.callout = { ...job.callout, madeSafeAt: new Date(Date.parse(visit) + 3_600_000).toISOString(), note: "done" };
    ph = rooferPhases(db, req, offer, live);
    expect(current(ph, Date.parse(visit) + 2 * 3_600_000).text).toMatch(/job done$/);
    expect(current(ph, Date.parse(visit) + 2 * 3_600_000).live).toBe(false);
  });
  it("shows 'coming back' after the homeowner reports a problem", () => {
    const job = db.jobs.find((j) => j.id === "j-live")!;
    job.callout = { ...job.callout, homeownerIssue: { at: new Date(Date.parse(visit) + 2 * 3_600_000).toISOString(), text: "still dripping" } };
    const ph = rooferPhases(db, req, offer, live);
    expect(current(ph, Date.parse(visit) + 3 * 3_600_000).text).toMatch(/^Coming back/);
  });
});

describe("homeowner's live map only appears once a roofer accepts", () => {
  it("no map while waiting for replies; the accepted roofer shows at their base until the day", async () => {
    const { homeLive, hasRoofer } = await import("./hometrack");
    const db = seedDb(NOW);
    db.homeowners.push({ id: "h-map", key: "k", name: "Ann Test", phone: "07700 900000", email: "", address: "2 B St", town: "Dumfries" } as (typeof db.homeowners)[number]);
    const offer: ServiceRequest["offers"][number] = { rooferId: "cairn", status: "sent" };
    const req: ServiceRequest = { id: "sr-map", token: "m", homeownerId: "h-map", kind: "quote", jobType: "repair", town: "Dumfries", address: "2 B St", description: "", createdAt: new Date(NOW).toISOString(), status: "open", offers: [offer], timeline: [] };
    db.serviceRequests.push(req);
    expect(hasRoofer(await homeLive(db, "h-map", NOW))).toBe(false); // sent, nobody has accepted yet
    db.jobs.push({ id: "j-map", rooferId: "cairn", customerId: "c", ref: "CC-998", title: "Survey", type: "repair", status: "quoted", address: "2 B St", town: "Dumfries", quoteValue: 0, labourDaysQuoted: 1, days: 1, crewIds: [], createdAt: req.createdAt, photos: [], notes: "" });
    Object.assign(offer, { status: "accepted", jobId: "j-map", visitAt: new Date(NOW + 3 * 86_400_000).toISOString() });
    const live = await homeLive(db, "h-map", NOW);
    expect(hasRoofer(live)).toBe(true);
    expect(live!.booked).toHaveLength(1);
    expect(live!.booked[0]).toMatchObject({ roofer: "Cairn Campbell", reason: "Survey visit" });
    Object.assign(offer, { outcome: "not_chosen" }); // the homeowner picked someone else: that roofer drops off
    expect(hasRoofer(await homeLive(db, "h-map", NOW))).toBe(false);
  });
});
