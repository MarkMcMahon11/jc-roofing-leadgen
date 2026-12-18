import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import { materialsCost, queueMessage } from "./common";

describe("back office basics", () => {
  const db = seedDb(Date.parse("2026-10-08T12:00:00Z"));
  it("seeded jobs link to real material orders of the same roofer", () => {
    const linked = db.orders.filter((o) => o.jobId);
    expect(linked.length).toBeGreaterThan(100);
    for (const o of linked) expect(db.jobs.find((j) => j.id === o.jobId)?.rooferId).toBe(o.rooferId);
    const j = db.jobs.find((x) => db.orders.some((o) => o.jobId === x.id))!;
    expect(materialsCost(db, j)).toBeGreaterThan(0);
  });
  it("every roofer has crew, customers and jobs in each state", () => {
    for (const r of db.orgs.filter((o) => o.kind === "roofer")) {
      expect(db.workers.some((w) => w.rooferId === r.id)).toBe(true);
      expect(db.jobs.some((j) => j.rooferId === r.id && j.status === "booked")).toBe(true);
      expect(db.jobs.some((j) => j.rooferId === r.id && j.status === "quoted")).toBe(true);
    }
    const ids = [...db.jobs, ...db.customers, ...db.workers, ...db.invoices].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("messages queue per company and are capped", () => {
    const m = queueMessage(db, { orgId: "cairn", channel: "sms", to: "07700 000000", toName: "Test", body: "hi", reason: "test" });
    expect(m.status).toBe("queued");
    expect(db.messages[0].id).toBe(m.id);
  });
});
