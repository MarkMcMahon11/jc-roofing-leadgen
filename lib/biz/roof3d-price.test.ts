import { describe, expect, it } from "vitest";
import { repriceFromHouse } from "./roof3d-price";
import { pageOf, priceRange } from "../quotepage";
import { guessSpec, roofArea, type HouseSpec } from "../roof3d";
import type { PageEstimate } from "../types";

const page = pageOf({});
const mat = page.materials.find((m) => m.kind === "slate")!;
const base: PageEstimate = {
  service: "roof", details: `${mat.label} (${mat.colours[0]})`, propertyType: "semi", homeAge: "1919-1960", listed: "no", urgency: "3-months", postcode: "DG1 1JD",
  low: 1, high: 2, basis: "about 85 m² (estimated)", roofM2: 85, measured: false, material: mat.id, earliestStart: "2027-02-01", inArea: true,
};
const semi = (o: Partial<HouseSpec> = {}): HouseSpec => ({ ...guessSpec({ propertyType: "semi", kind: "slate" }), ...o });

describe("repriceFromHouse", () => {
  it("prices the roof from the customer's measurements, with the roofer's own rates", () => {
    const h = semi({ size: { length: 7, depth: 8 } });
    const next = repriceFromHouse(base, h, page)!;
    const m2 = roofArea(h, h.size!);
    const want = priceRange({ service: "roof", material: mat.id, propertyType: "semi", homeAge: "1919-1960", listed: "no" }, page, m2, "customer")!;
    expect(next).toMatchObject({ roofM2: m2, low: want.low, high: want.high, sizedBy: "customer", basis: `about ${m2} m² (from your measurements)` });
    expect(next.earliestStart).toBe(base.earliestStart); // everything else kept
  });
  it("finds the material from the details line on older enquiries", () => {
    const { material: _m, ...old } = base;
    void _m;
    expect(repriceFromHouse(old, semi({ size: { length: 7, depth: 8 } }), page)?.material).toBe(mat.id);
  });
  it("leaves the price alone when there's nothing to change", () => {
    expect(repriceFromHouse(base, semi(), page)).toBeNull(); // no measurements
    expect(repriceFromHouse({ ...base, measured: true }, semi({ size: { length: 7, depth: 8 } }), page)).toBeNull(); // measured from the air wins
    expect(repriceFromHouse({ ...base, service: "repair" }, semi({ size: { length: 7, depth: 8 } }), page)).toBeNull();
    expect(repriceFromHouse({ ...base, noPrice: true }, semi({ size: { length: 7, depth: 8 } }), page)).toBeNull();
    const once = repriceFromHouse(base, semi({ size: { length: 7, depth: 8 } }), page)!;
    expect(repriceFromHouse(once, semi({ size: { length: 7, depth: 8 } }), page)).toBeNull(); // same again
  });
  it("won't price a roof bigger than any house", () => {
    expect(repriceFromHouse(base, semi({ form: "detached", size: { length: 40, depth: 20 } }), page)).toBeNull();
  });
  it("goes back to the typical size if they take their measurements off", () => {
    const measured = repriceFromHouse(base, semi({ size: { length: 7, depth: 8 } }), page)!;
    const back = repriceFromHouse(measured, semi(), page)!;
    expect(back.roofM2).toBe(85);
    expect(back.sizedBy).toBeUndefined();
    expect(back.basis).toBe("about 85 m² (estimated)");
  });
});
