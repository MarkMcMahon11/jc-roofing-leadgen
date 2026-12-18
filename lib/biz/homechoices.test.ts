import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import { groupsForJob, optionsFor, planWithChoices, CHOICE_GROUPS } from "./homechoices";
import { draftOrders } from "./sitematerials";

const NOW = Date.parse("2026-10-16T09:00:00Z");

describe("homeowner material choices", () => {
  const db = seedDb(NOW);
  it("offers slates/tiles for a re-slate with origin and stock", () => {
    const g = groupsForJob("reslate").find((x) => x.id === "covering")!;
    const o = optionsFor(db, g, "Dumfries", "reslate", NOW);
    expect(o.length).toBeGreaterThan(2);
    expect(o.some((x) => x.sku === "SL-WE-5025" && /Penrhyn/.test(x.origin))).toBe(true);
    expect(o[0].usual).toBe(true); // the roofers' usual comes first
  });
  it("swaps the chosen covering into the plan, keeping the amount", () => {
    const { plan, changes } = planWithChoices(db, [{ sku: "SL-SP-5025", qty: 1400 }, { sku: "BT-2550-48", qty: 70 }], [{ group: "covering", sku: "SL-WE-5025" }]);
    expect(plan).toContainEqual({ sku: "SL-WE-5025", qty: 1400 }); // slate for slate: same coverage
    expect(plan.some((l) => l.sku === "SL-SP-5025")).toBe(false);
    expect(changes[0].from).toBe("SL-SP-5025");
    // slates → tiles converts by roof area (20 slates ≈ 10 Marley Modern tiles per m²)
    expect(planWithChoices(db, [{ sku: "SL-SP-5025", qty: 1400 }], [{ group: "covering", sku: "TL-MOD-SG" }]).plan).toContainEqual({ sku: "TL-MOD-SG", qty: 700 });
  });
  it("splits an order across suppliers when none has enough", () => {
    const o = (supplierId: string, left: number, trusted: boolean, miles: number) => ({ supplierId, name: supplierId, short: supplierId, color: "#000", town: "", price: 1, left, onOrder: 0, miles, trusted, unit: "x" });
    const offers = new Map([["A", [o("near", 30, false, 2), o("far", 50, false, 20)]]]);
    const d = draftOrders([{ sku: "A", name: "A", unit: "x", needed: 70, delivered: 0, coming: 0, short: 70 }], offers, db.orgs.find((x) => x.id === "cairn")!);
    const total = d.flatMap((x) => x.lines).reduce((t, l) => t + l.qty, 0);
    expect(total).toBe(70);
    expect(d.length).toBe(2);
    expect(d.find((x) => x.supplierId === "near")!.lines[0].qty).toBe(30);
  });
  it("every group has at least one product on the network", () => {
    for (const g of CHOICE_GROUPS) expect(optionsFor(db, g, "Dumfries", g.jobs[0], NOW).length).toBeGreaterThan(0);
  });
});
