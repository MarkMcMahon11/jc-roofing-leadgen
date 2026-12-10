import { describe, expect, it } from "vitest";
import { seedDb } from "./seed";
import { allRecords, applyDemoSignoffs, filterRecords, findRecord, recordCounts, recordsFor } from "./records";

const NOW = Date.parse("2026-12-10T12:00:00Z");

describe("records library", () => {
  const db = seedDb(NOW);
  applyDemoSignoffs(db);
  const all = allRecords(db);

  it("files sample signed records for finished deliveries, collections, lorries and jobs", () => {
    const c = recordCounts(all);
    expect(c.by.delivery).toBeGreaterThan(0);
    expect(c.by.goods_in + c.by.job).toBeGreaterThan(0);
    expect(all.every((r) => r.s.sig === "demo")).toBe(true);
    expect([...all].sort((a, b) => b.at.localeCompare(a.at)).map((r) => r.no)).toEqual(all.map((r) => r.no)); // newest first
  });

  it("each business only sees the records it keeps", () => {
    const supplierId = db.orgs.find((o) => o.kind === "supplier")!.id;
    const rooferId = db.orgs.find((o) => o.kind === "roofer")!.id;
    const s = recordsFor(db, supplierId);
    const r = recordsFor(db, rooferId);
    expect(s.every((x) => x.orgs.includes(supplierId) && x.kind !== "job")).toBe(true);
    expect(r.every((x) => x.orgs.includes(rooferId) && x.kind !== "goods_in")).toBe(true);
    expect(recordsFor(db, "all").length).toBe(all.length);
    const job = all.find((x) => x.kind === "job");
    if (job) expect(findRecord(db, supplierId, "job", job.id)).toBeUndefined();
  });

  it("searches by name, document number and type, and finds problems", () => {
    const one = all[0];
    expect(filterRecords(all, { q: one.no.toLowerCase() }).map((x) => x.no)).toContain(one.no);
    expect(filterRecords(all, { q: one.s.name.split(" ")[0] }).length).toBeGreaterThan(0);
    expect(filterRecords(all, { kind: "delivery" }).every((x) => x.kind === "delivery")).toBe(true);
    expect(filterRecords(all, { show: "problems" }).every((x) => !x.s.allGood)).toBe(true);
    expect(filterRecords(all, { q: "zzz-no-such-thing" })).toEqual([]);
  });

  it("never overwrites a real signed record", () => {
    const d = seedDb(NOW);
    const o = d.orders.find((x) => x.status === "delivered")!;
    o.handover = { name: "Real Person", at: o.updatedAt, by: "x", allGood: true, sig: "real.png" };
    applyDemoSignoffs(d);
    expect(o.handover.sig).toBe("real.png");
  });
});
