// The instant price again, once the customer has measured their house in "See your new roof go on" (lib/roof3d.ts).
import { ROOF_M2, priceRange, type PriceInput } from "../quotepage";
import { roofArea, type HouseSpec } from "../roof3d";
import type { PageEstimate, QuotePage } from "../types";

/** Roofs bigger or smaller than this aren't priced from the customer's measurements (same bounds as measuring from the air). */
const ROOF_BOUNDS = [20, 600] as const;

/**
 * The new estimate from their measurements, or back to the typical size if they took them away. Null when nothing
 * changes: not a new roof, measured from the air (that wins), no price shown, a roof outside sensible bounds, or the same size.
 */
export function repriceFromHouse(e: PageEstimate, h: HouseSpec, p: QuotePage): PageEstimate | null {
  if (e.service !== "roof" || e.noPrice || e.measured) return null;
  const mat = (e.material ? p.materials.find((m) => m.id === e.material) : undefined) ?? p.materials.find((m) => e.details.startsWith(m.label));
  if (!mat) return null;
  const mine = h.size ? roofArea(h, h.size) : null;
  if (mine !== null && (mine < ROOF_BOUNDS[0] || mine > ROOF_BOUNDS[1])) return null;
  if (mine === null && e.sizedBy !== "customer") return null;
  const roofM2 = mine ?? ROOF_M2[e.propertyType as PriceInput["propertyType"]];
  if (!roofM2 || (roofM2 === e.roofM2 && (mine !== null) === (e.sizedBy === "customer"))) return null;
  const q: PriceInput = { service: "roof", material: mat.id, propertyType: e.propertyType as PriceInput["propertyType"], homeAge: e.homeAge, listed: e.listed };
  const price = priceRange(q, p, roofM2, mine !== null ? "customer" : false);
  if (!price) return null;
  const next: PageEstimate = { ...e, low: price.low, high: price.high, basis: price.basis, roofM2, material: mat.id, sizedBy: "customer" };
  if (mine === null) delete next.sizedBy;
  return next;
}
