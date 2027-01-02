// Roof take-off: from a roof's measurements (the outside walls, the pitch, pointed or sloped ends) to the exact
// materials a re-roof needs: slates or tiles, battens, membrane, ridge and hip, verges, lead and fixings, with waste.
// Pure and safe in the browser: the job page shows the list as the roofer types, and the server works it out again
// before anything is saved or ordered.
import { z } from "zod";
import { EAVES, VERGE } from "../roof3d";

/**
 * Coverings the take-off knows, with typical coverage at the usual headlap (slates 500×250 at a 100 mm headlap:
 * 200 mm gauge, 20 a m²; Marley Modern 9.7 a m²; Redland 49 16.1 a m²). The manufacturer's fixing spec for the roof's
 * pitch and exposure is the final word: the list can be changed before it's saved.
 */
export const COVERINGS = {
  "SL-SP-5025": { label: "Spanish slate 500×250", kind: "slate", perM2: 20, gauge: 0.2, width: 0.25, batten: "BT-2550-48", nail: "NL-CU-38", nailsEach: 2, nailsPerKg: 330, waste: 10 },
  "SL-WE-5025": { label: "Welsh slate 500×250", kind: "slate", perM2: 20, gauge: 0.2, width: 0.25, batten: "BT-2550-48", nail: "NL-CU-38", nailsEach: 2, nailsPerKg: 330, waste: 10 },
  "TL-MOD-SG": { label: "Marley Modern tile", kind: "tile", perM2: 9.7, gauge: 0.345, width: 0.3, batten: "BT-2538-48", nail: "NL-ANNULAR", nailsEach: 1, nailsPerKg: 280, waste: 5 },
  "TL-R49-GR": { label: "Redland 49 tile", kind: "tile", perM2: 16.1, gauge: 0.306, width: 0.203, batten: "BT-2538-48", nail: "NL-ANNULAR", nailsEach: 1, nailsPerKg: 280, waste: 5 },
} as const;
export type CoveringSku = keyof typeof COVERINGS;
const COVERING_SKUS = Object.keys(COVERINGS) as [CoveringSku, ...CoveringSku[]];

const BATTEN_M = 4.8; // battens come in 4.8 m lengths
const MEMBRANE_M2 = 67.5; // a 1.5 × 50 m roll, laid with 150 mm laps: 1.35 m × 50 m
const RIDGE_PER_M = 2.22; // 450 mm half-round ridge and hip tiles
const RAFTER_CENTRES = 0.4; // battens nailed at every rafter, 400 mm apart
const BATTEN_NAILS_PER_TUB = 375; // 65 mm galvanised clouts, about 150 a kg, 2.5 kg tub

/** What the roofer measures (metres and degrees). */
export const TakeoffInput = z.object({
  covering: z.enum(COVERING_SKUS),
  roof: z.enum(["gable", "hip"]), // pointed ends (gables) or sloped all round (hips)
  length: z.number().min(3).max(60), // outside walls along the ridge
  depth: z.number().min(3).max(25), // outside walls front to back
  pitch: z.number().int().min(15).max(60),
  ends: z.union([z.literal(0), z.literal(1), z.literal(2)]), // ends that are open: 2 detached, 1 semi, 0 mid-terrace
  chimneys: z.number().int().min(0).max(6),
  valleys: z.number().min(0).max(80), // metres of valley
  abutments: z.number().min(0).max(80), // metres where the roof meets a wall (needs lead flashing)
  waste: z.number().int().min(0).max(30), // % extra on slates or tiles for breakages and cuts
});
export type TakeoffInput = z.infer<typeof TakeoffInput>;

export const defaultTakeoff = (c: CoveringSku = "SL-SP-5025"): TakeoffInput => ({ covering: c, roof: "gable", length: 9, depth: 7.5, pitch: COVERINGS[c].kind === "slate" ? 40 : 35, ends: 2, chimneys: 1, valleys: 0, abutments: 0, waste: COVERINGS[c].waste });

const r1 = (x: number) => Math.round(x * 10) / 10;

/** The roof's sizes: slope area, and the lengths of ridge, hips, eaves, verges and one rafter (from eaves to ridge). */
export function roofGeometry(v: TakeoffInput) {
  const p = (v.pitch * Math.PI) / 180;
  const D = v.depth + 2 * EAVES; // front to back, with the overhang at both eaves
  const L = v.length + v.ends * (v.roof === "hip" ? EAVES : VERGE); // along the ridge, with an overhang at each open end
  const half = D / 2;
  const rafter = half / Math.cos(p);
  const area = (L * D) / Math.cos(p); // true for pointed ends and sloped-all-round roofs of one pitch
  if (v.roof === "gable") return { area: r1(area), ridge: r1(L), hips: 0, eaves: r1(2 * L), verges: r1(v.ends * 2 * rafter), rafter: r1(rafter) };
  const hip = Math.sqrt(2 * half * half + (half * Math.tan(p)) ** 2); // one hip, corner to ridge
  return { area: r1(area), ridge: r1(Math.max(0, L - v.ends * half)), hips: r1(v.ends * 2 * hip), eaves: r1(2 * L + v.ends * D), verges: 0, rafter: r1(rafter) };
}

export type TakeoffLine = { sku: string; qty: number; why: string };
export type Takeoff = { geometry: ReturnType<typeof roofGeometry>; lines: TakeoffLine[] };

/**
 * The materials list. `sold` is the set of items sold on the network; anything the network doesn't stock is left off
 * (the roofer adds it by hand). Slates and tiles are rounded up to the next 10.
 */
export function takeoff(v: TakeoffInput, sold?: Set<string>): Takeoff {
  const g = roofGeometry(v);
  const c = COVERINGS[v.covering];
  const slate = c.kind === "slate";
  const out: TakeoffLine[] = [];
  const add = (sku: string, qty: number, why: string) => { if (qty > 0 && (!sold || sold.has(sku))) out.push({ sku, qty, why }); };
  const m = (x: number) => `${r1(x)} m`;

  const eavesCourse = slate ? Math.ceil(g.eaves / c.width) : 0; // a slated eaves starts with an extra short course
  const covering = Math.ceil((g.area * c.perM2 * (1 + v.waste / 100) + eavesCourse) / 10) * 10;
  add(v.covering, covering, `${g.area} m² × ${c.perM2} a m² + ${v.waste}% for breakages and cuts${eavesCourse ? `, plus an extra course along ${m(g.eaves)} of eaves` : ""}`);

  const battenM = (g.area / c.gauge) * 1.1;
  add(c.batten, Math.ceil(battenM / BATTEN_M), `${Math.round(battenM)} m at a ${c.gauge * 1000} mm gauge (10% for joints and offcuts), in ${BATTEN_M} m lengths`);
  add(c.nail, Math.ceil((covering * c.nailsEach) / c.nailsPerKg), `${c.nailsEach === 2 ? "2 nails a slate" : "1 nail a tile"}: about ${c.nailsPerKg} to the kg`);
  add("NL-GAL-65", Math.ceil(battenM / RAFTER_CENTRES / BATTEN_NAILS_PER_TUB), "Batten nails: one at every rafter (400 mm centres), about 375 a tub");
  add("MB-PERMO", Math.ceil((g.area * 1.05) / MEMBRANE_M2), `${g.area} m² + 5%: a roll covers about ${MEMBRANE_M2} m² with 150 mm laps`);

  const ridgeHip = g.ridge + g.hips;
  if (ridgeHip > 0) {
    add("RD-HR-GY", Math.ceil(ridgeHip * RIDGE_PER_M) + 1, `${m(g.ridge)} of ridge${g.hips ? ` and ${m(g.hips)} of hips` : ""} in 450 mm ridge tiles, plus 1 to finish`);
    if (!slate) add("RD-DRY-6M", Math.ceil(ridgeHip / 6), `Dry-fix ridge${g.hips ? " and hip" : ""}: one kit per 6 m`);
  }
  if (!slate && g.verges > 0) add("VG-DRY-UNI", Math.ceil(Math.ceil(g.verges / c.gauge) / 2), `${m(g.verges)} of verge: one unit per tile course, sold in pairs`);
  if (slate && ridgeHip + g.verges > 0) {
    add("CM-25", Math.ceil(ridgeHip / 5 + g.verges / 8), `Mortar for bedding the ridge${g.hips ? ", hips" : ""}${g.verges ? " and verges" : ""}`);
    add("SD-BULK", 1, "Sand for the mortar");
  }

  // Lead: each chimney gets step flashings (code 4, 150 mm) and a back gutter and apron (code 5, 450 mm)
  add("LD-C4-150", v.chimneys + Math.ceil((v.abutments * 1.1) / 6), [v.chimneys && `${v.chimneys} chimney${v.chimneys > 1 ? "s" : ""}: step flashings, one 6 m roll each`, v.abutments && `${m(v.abutments)} of abutment flashing + 10% laps`].filter(Boolean).join("; "));
  add("LD-C5-450", v.chimneys + Math.ceil((v.valleys * 1.1) / 3), [v.chimneys && `${v.chimneys} chimney${v.chimneys > 1 ? "s" : ""}: back gutter and front apron`, v.valleys && `${m(v.valleys)} of valley + 10% laps, in 3 m rolls`].filter(Boolean).join("; "));
  add("LD-SEAL", v.chimneys + Math.ceil(v.abutments / 6), "Lead sealant for the chimney and wall flashings");
  return { geometry: g, lines: out };
}

/** The take-off from a homeowner's 3D house (their quote page or request), as a starting point for the roofer. */
export function takeoffFromHouse(h: { form: string; roof: "gable" | "hip"; chimney: boolean; kind: "slate" | "tile"; pitch?: "shallow" | "medium" | "steep"; size?: { length: number; depth: number } }): TakeoffInput {
  const covering: CoveringSku = h.kind === "tile" ? "TL-MOD-SG" : "SL-SP-5025";
  const base = defaultTakeoff(covering);
  const pitch = h.pitch === "shallow" ? 25 : h.pitch === "steep" ? 45 : h.pitch === "medium" ? 35 : base.pitch;
  const ends = h.form === "terrace" ? 0 : h.form === "semi" ? 1 : 2;
  return { ...base, roof: h.roof, pitch, ends, chimneys: h.chimney ? 1 : 0, ...(h.size ? { length: h.size.length, depth: h.size.depth } : {}) };
}
