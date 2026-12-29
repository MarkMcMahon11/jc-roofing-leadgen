// The instant price again, once the customer has measured their house in "See your new roof go on" (lib/roof3d.ts).
import { estimate } from "./pricing";
import { FALLBACK_M2 } from "./roof";
import { roofArea, type HouseSpec } from "./roof3d";
import type { Lead, Settings } from "./types";

/** Roofs bigger or smaller than this aren't priced from the customer's measurements (same bounds as measuring from the air). */
export const ROOF_BOUNDS = [20, 600] as const;

export type Reprice = Pick<Lead, "low" | "high" | "basis" | "roofAreaM2" | "roofSource">;

/**
 * The new price for a new roof from the customer's measurements, or back to the typical size if they took them away.
 * Null when nothing changes: not a new roof, no price shown, measured from the air (that wins), already quoted or
 * closed by the office, a roof outside sensible bounds, or the same size as now.
 */
export function repriceFromHouse(lead: Lead, h: HouseSpec, s: Settings): Reprice | null {
  if (lead.service !== "roof" || lead.noPrice || lead.roofSource === "solar-api" || !lead.material) return null;
  if (lead.status !== "new" && lead.status !== "contacted") return null; // the office has sent a proper quote (or closed it)
  const mine = h.size ? roofArea(h, h.size) : null;
  if (mine !== null && (mine < ROOF_BOUNDS[0] || mine > ROOF_BOUNDS[1])) return null;
  if (mine === null && lead.roofSource !== "customer") return null;
  const area = mine ?? FALLBACK_M2[lead.propertyType]; // a typical roof for their home type
  const source: Lead["roofSource"] = mine !== null ? "customer" : "estimate";
  if (area === lead.roofAreaM2 && source === lead.roofSource) return null;
  const est = estimate(lead, s, area, source);
  if (!est) return null;
  return { low: est.low, high: est.high, basis: est.basis, roofAreaM2: area, roofSource: source };
}
