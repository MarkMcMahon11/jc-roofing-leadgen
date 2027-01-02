import { describe, expect, it } from "vitest";
import { automateRepeat, REVIEW_REASON, stormAlert, YEARLY_REASON } from "./repeat";
import type { Customer, Db, Job } from "../types";

const DAY = 86_400_000;
const NOW = Date.parse("2026-10-08T09:00:00Z");

function mkDb(): Db {
  const cust = (id: string, o: Partial<Customer> = {}): Customer => ({ id, rooferId: "r1", name: `Mrs ${id} Smith`, phone: "07700 900000", email: "", address: "1 High St", town: "Annan", createdAt: "2025-01-01T00:00:00Z", ...o });
  const job = (id: string, customerId: string, daysAgo: number, o: Partial<Job> = {}): Job => ({
    id, rooferId: "r1", customerId, ref: id, title: "Re-slate", type: "reslate", status: "complete", address: "1 High St", town: "Annan",
    quoteValue: 5000, labourDaysQuoted: 3, days: 3, crewIds: [], createdAt: "2025-01-01T00:00:00Z", completedAt: new Date(NOW - daysAgo * DAY).toISOString(), photos: [], notes: "", ...o,
  });
  return {
    version: 1, rev: 1, seededAt: "", users: [], products: [], movements: [], orders: [], purchaseOrders: [], notifications: [], workers: [], timesheets: [], invoices: [], hires: [], leftovers: [], messages: [], legalAcceptances: [], dataRequests: [], homeowners: [], serviceRequests: [], heldOrders: [], joinRequests: [], cisMonths: [], moneyChecks: [], conversations: [], loginCodes: [], reminderTicks: [], vehicles: [], vanServices: [], fines: [], expenses: [], outsideSuppliers: [], outsideOrders: [], statements: [], applicants: [], posts: [],
    orgs: [{ id: "r1", kind: "roofer", name: "Solway Roofing (demo)", short: "SR", town: "Annan", phone: "01461 000000", color: "#000" }],
    customers: [cust("a"), cust("b"), cust("c", { remindersOff: true }), cust("d"), cust("e", { phone: "", email: "" }), cust("f", { town: "Dumfries" })],
    jobs: [
      job("j-2d", "a", 2), // too soon for a review
      job("j-3d", "b", 3), // review due
      job("j-yr-off", "c", 350), // yearly, but opted out
      job("j-yr", "d", 350), // yearly due
      job("j-nocontact", "e", 4), // can't reach
      job("j-old", "f", 200), // neither
      job("j-open", "a", 10, { status: "in_progress", completedAt: undefined }),
    ],
    counters: { order: 1, po: 1, id: 1 },
  };
}

describe("automateRepeat", () => {
  it("asks for a review 3 days after completion, not before", () => {
    const db = mkDb();
    automateRepeat(db, NOW);
    expect(db.jobs.find((j) => j.id === "j-3d")!.reviewRequestedAt).toBe(new Date(NOW).toISOString());
    expect(db.jobs.find((j) => j.id === "j-2d")!.reviewRequestedAt).toBeUndefined();
    const m = db.messages.find((x) => x.reason === REVIEW_REASON)!;
    expect(m.ref).toBe("j-3d");
    expect(m.channel).toBe("sms");
    expect(m.body).toContain("https://g.page/r/YOUR-REVIEW-LINK");
    expect(m.body).toContain("Hi Mrs Smith");
    expect(m.body).not.toContain("(demo)");
    // A day later the 2-day job is due.
    automateRepeat(db, NOW + DAY);
    expect(db.jobs.find((j) => j.id === "j-2d")!.reviewRequestedAt).toBeDefined();
  });
  it("sends yearly reminders 11–12 months on, respecting opt-out", () => {
    const db = mkDb();
    automateRepeat(db, NOW);
    const yearly = db.messages.filter((x) => x.reason === YEARLY_REASON);
    expect(yearly.map((x) => x.ref)).toEqual(["j-yr"]);
  });
  it("is idempotent", () => {
    const db = mkDb();
    const first = automateRepeat(db, NOW);
    expect(first).toBe(2);
    expect(automateRepeat(db, NOW)).toBe(0);
    expect(automateRepeat(db, NOW + 5 * DAY)).toBe(1); // only j-2d's review becomes due; yearly not repeated
    expect(automateRepeat(db, NOW + 6 * DAY)).toBe(0);
    expect(db.messages.filter((x) => x.reason === YEARLY_REASON)).toHaveLength(1);
  });
  it("leaves customers without contact details and unfinished jobs alone", () => {
    const db = mkDb();
    automateRepeat(db, NOW);
    expect(db.messages.some((x) => x.ref === "j-nocontact" || x.ref === "j-open" || x.ref === "j-old")).toBe(false);
  });
});

describe("stormAlert", () => {
  it("texts past customers in the chosen towns, skipping opt-outs and repeats", () => {
    const db = mkDb();
    expect(stormAlert(db, "r1", ["annan"], "gusts of 60 mph Thursday — want a roof check? Reply YES", NOW)).toEqual({ sent: 3, skipped: 2 });
    expect(db.messages.every((m) => m.toName !== "Mrs c Smith")).toBe(true);
    // Again the same day: nobody gets a second text.
    expect(stormAlert(db, "r1", "all", "again", NOW + 3600_000)).toEqual({ sent: 1, skipped: 5 });
  });
});
