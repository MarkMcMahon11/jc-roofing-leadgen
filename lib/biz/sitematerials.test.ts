import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import { materialsPlan, siteLines, sitesRunningLow, draftOrders } from "./sitematerials";
import type { Job } from "../types";

const NOW = Date.parse("2026-10-16T09:00:00Z");

describe("site materials", () => {
  const db = seedDb(NOW);
  const cairn = db.orgs.find((o) => o.id === "cairn")!;

  it("plans materials from job type and size", () => {
    const small = materialsPlan({ type: "reslate", quoteValue: 4000 } as Job);
    const big = materialsPlan({ type: "reslate", quoteValue: 16000 } as Job);
    const slates = (p: { sku: string; qty: number }[]) => p.find((x) => x.sku === "SL-SP-5025")!.qty;
    expect(slates(big)).toBeGreaterThan(slates(small));
    expect(slates(small) % 10).toBe(0);
    expect(materialsPlan({ type: "flat", quoteValue: 4000, materials: [{ sku: "X", qty: 2 }] } as Job)).toEqual([{ sku: "X", qty: 2 }]);
  });

  it("shortfall = needed − delivered − on the way, never negative", () => {
    for (const j of db.jobs.filter((x) => x.rooferId === "cairn" && x.status === "in_progress")) {
      for (const l of siteLines(db, j)) {
        expect(l.short).toBe(Math.max(0, l.needed - l.delivered - l.coming));
      }
    }
  });

  it("flags some but not all active Cairn Campbell sites, each with a ready order", () => {
    const active = db.jobs.filter((j) => j.rooferId === "cairn" && (j.status === "in_progress" || j.status === "booked")).length;
    const low = sitesRunningLow(db, cairn, NOW);
    console.log(`Cairn Campbell: ${low.length} of ${active} active sites running low`);
    expect(low.length).toBeGreaterThan(0);
    expect(low.length).toBeLessThan(active);
    for (const s of low) {
      const drafted = s.drafts.flatMap((d) => d.lines).reduce((t, l) => t + l.qty, 0);
      expect(drafted).toBe(s.shortLines.reduce((t, l) => t + l.short, 0));
    }
  });

  it("prefers one trusted supplier that can supply everything", () => {
    const short = [{ sku: "A", name: "A", unit: "x", needed: 5, delivered: 0, coming: 0, short: 5 }, { sku: "B", name: "B", unit: "x", needed: 2, delivered: 0, coming: 0, short: 2 }];
    const o = (supplierId: string, left: number, trusted: boolean, miles: number) => ({ supplierId, name: supplierId, short: supplierId, color: "#000", town: "", price: 1, left, onOrder: 0, miles, trusted, unit: "x" });
    const offers = new Map([["A", [o("near", 10, false, 1), o("trust", 10, true, 20)]], ["B", [o("near", 0, false, 1), o("trust", 10, true, 20)]]]);
    const d = draftOrders(short, offers, cairn);
    expect(d).toHaveLength(1);
    expect(d[0].supplierId).toBe("trust");
  });
});

describe("materials list editing", () => {
  it("a saved list replaces the suggested one; clearing goes back", () => {
    const job = { type: "retile", quoteValue: 6500 } as Job;
    const suggested = materialsPlan(job);
    expect(suggested.length).toBeGreaterThan(0);
    expect(materialsPlan({ ...job, materials: [{ sku: "TL-MOD-SG", qty: 1200 }] })).toEqual([{ sku: "TL-MOD-SG", qty: 1200 }]);
    expect(materialsPlan({ ...job, materials: [] })).toEqual(suggested);
  });
});
