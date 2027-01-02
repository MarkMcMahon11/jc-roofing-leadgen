import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import { roofArea } from "../roof3d";
import { siteStatus } from "./sitematerials";
import { defaultTakeoff, roofGeometry, takeoff, takeoffFromHouse, TakeoffInput } from "./takeoff";

const NOW = Date.parse("2027-01-04T09:00:00Z");
const slate = (o: Partial<TakeoffInput> = {}) => ({ ...defaultTakeoff("SL-SP-5025"), ...o });
const qty = (t: ReturnType<typeof takeoff>, sku: string) => t.lines.find((l) => l.sku === sku)?.qty ?? 0;

describe("the roof's sizes", () => {
  it("works out a pointed-end roof", () => {
    // 9 × 7.5 m walls, 40°: 9.4 × 8.1 m with the overhangs = 76.1 m² on plan, 99.4 m² on the slope
    const g = roofGeometry(slate({ length: 9, depth: 7.5, pitch: 40 }));
    expect(g).toEqual({ area: 99.4, ridge: 9.4, hips: 0, eaves: 18.8, verges: 21.1, rafter: 5.3 });
  });
  it("agrees with the customer's 3D roof for the same house", () => {
    const h = { form: "detached" as const, roof: "hip" as const, pitch: "medium" as const, kind: "tile" as const };
    const g = roofGeometry({ ...takeoffFromHouse({ ...h, chimney: false, size: { length: 10, depth: 8 } }) });
    expect(Math.round(g.area)).toBe(roofArea(h, { length: 10, depth: 8 }));
  });
  it("a hipped roof has hips and no verges; a semi has one open end", () => {
    const hip = roofGeometry(slate({ roof: "hip", length: 10, depth: 8, pitch: 35 }));
    expect(hip.verges).toBe(0);
    expect(hip.hips).toBeGreaterThan(0);
    expect(hip.ridge).toBe(r1(10.6 - 8.6)); // the ridge stops half the depth in from each hipped end
    const semi = roofGeometry(slate({ ends: 1 }));
    expect(semi.verges).toBeCloseTo(roofGeometry(slate()).verges / 2, 0);
  });
});
const r1 = (x: number) => Math.round(x * 10) / 10;

describe("the materials list", () => {
  it("slates: 20 a m² plus waste and an eaves course, rounded up to the next 10", () => {
    const t = takeoff(slate({ length: 9, depth: 7.5, pitch: 40, waste: 10 }));
    // 99.4 × 20 × 1.1 = 2186.8, + 18.8 / 0.25 = 76 → 2263 → 2270
    expect(qty(t, "SL-SP-5025")).toBe(2270);
    expect(qty(t, "BT-2550-48")).toBe(Math.ceil((99.4 / 0.2) * 1.1 / 4.8)); // 114 lengths
    expect(qty(t, "NL-CU-38")).toBe(Math.ceil(2270 * 2 / 330));
    expect(qty(t, "MB-PERMO")).toBe(2);
    expect(qty(t, "RD-HR-GY")).toBe(Math.ceil(9.4 * 2.22) + 1);
    expect(qty(t, "CM-25")).toBeGreaterThan(0); // bedded ridge and verges
    expect(qty(t, "VG-DRY-UNI")).toBe(0); // dry verges are for tiles
    expect(qty(t, "LD-C4-150")).toBe(1); // one chimney
    expect(t.lines.every((l) => l.why.length > 10)).toBe(true); // every line says how it was worked out
  });
  it("tiles: dry ridge and dry verges instead of mortar", () => {
    const t = takeoff({ ...defaultTakeoff("TL-MOD-SG"), chimneys: 0 });
    expect(qty(t, "TL-MOD-SG")).toBeGreaterThan(0);
    expect(qty(t, "BT-2538-48")).toBeGreaterThan(0);
    expect(qty(t, "RD-DRY-6M")).toBeGreaterThan(0);
    expect(qty(t, "VG-DRY-UNI")).toBeGreaterThan(0);
    expect(qty(t, "CM-25")).toBe(0);
    expect(qty(t, "LD-C4-150")).toBe(0);
  });
  it("valleys and walls add lead; a steeper roof needs more of everything", () => {
    const t = takeoff(slate({ chimneys: 0, valleys: 6, abutments: 8 }));
    expect(qty(t, "LD-C5-450")).toBe(3); // 6.6 m in 3 m rolls
    expect(qty(t, "LD-C4-150")).toBe(2); // 8.8 m in 6 m rolls
    expect(qty(takeoff(slate({ pitch: 50 })), "SL-SP-5025")).toBeGreaterThan(qty(takeoff(slate({ pitch: 30 })), "SL-SP-5025"));
  });
  it("leaves off anything the network doesn't sell", () => {
    const t = takeoff(slate(), new Set(["SL-SP-5025", "BT-2550-48"]));
    expect(t.lines.map((l) => l.sku)).toEqual(["SL-SP-5025", "BT-2550-48"]);
  });
  it("turns silly measurements away", () => {
    expect(TakeoffInput.safeParse(slate({ length: 1 })).success).toBe(false);
    expect(TakeoffInput.safeParse(slate({ pitch: 80 })).success).toBe(false);
    expect(TakeoffInput.safeParse({ ...slate(), covering: "XX" }).success).toBe(false);
  });
});

describe("from the measurements to an order", () => {
  it("the list becomes the job's materials, and the site check drafts the order from a supplier with stock", () => {
    const db = seedDb(NOW, { compact: true });
    const org = db.orgs.find((o) => o.id === "cairn")!;
    const job = db.jobs.find((j) => j.rooferId === "cairn" && j.type === "reslate" && (j.status === "booked" || j.status === "quoted"))!;
    job.status = "booked";
    job.startDate = new Date(NOW + 3 * 86_400_000).toISOString().slice(0, 10);
    const t = takeoff(slate(), new Set(db.products.map((p) => p.sku)));
    job.materials = t.lines.map((l) => ({ sku: l.sku, qty: l.qty }));
    const st = siteStatus(db, org, job.id, NOW);
    expect(st).not.toBeNull();
    const short = st!.shortLines.find((l) => l.sku === "SL-SP-5025")!;
    expect(short.needed).toBe(t.lines.find((l) => l.sku === "SL-SP-5025")!.qty);
    expect(st!.drafts.flatMap((d) => d.lines).find((l) => l.sku === "SL-SP-5025")?.qty).toBe(short.short);
    expect(st!.drafts[0].supplierId).toBe("healeys");
  });
});
