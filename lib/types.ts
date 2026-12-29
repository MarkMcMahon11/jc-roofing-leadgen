import type { ServiceId } from "./services";
import type { HouseSpec } from "./roof3d";

export type Material = "natural-slate" | "welsh-slate" | "fibre-cement-slate" | "clay-tile" | "concrete-tile";

export interface MaterialOption {
  id: Material;
  label: string;
  blurb: string;
  colours: string[];
  ratePerM2: number; // GBP per m2, fitted
  m2PerCrewDay: number;
}

export interface ServicePrices {
  repairMin: number;
  flatRatePerM2: number;
  flatMin: number;
  gutterCleanFrom: number;
  gutterReplacePerM: number;
  fasciaPerM: number;
  chimneyEach: number;
  chimneyFullExtra: number;
  chimneyAccess: number;
  solarPerKw: number;
}

export interface Settings {
  businessName: string;
  paused: boolean;
  minJobValue: number;
  serviceAreaPrefixes: string[]; // postcode outward prefixes e.g. "G", "EH", "FK"
  earliestStartManual: string; // ISO date, fallback when no calendar
  weeksBacklog: number; // used if no calendar: weeks until crew free (big jobs)
  quickJobWeeks: number; // weeks until crew free for small jobs (repairs, gutters, chimneys)
  prices: ServicePrices; // prices for everything except new pitched roofs
  materials: MaterialOption[];
  ownerPhone: string;
  ownerEmail: string;
}

export interface QuoteInput {
  address: string;
  postcode: string;
  placeId?: string; // set when the customer picked a Google-verified address
  lat?: number;
  lng?: number;
  homeAge: "pre-1919" | "1919-1960" | "1960-2000" | "newer";
  propertyType: "tenement" | "semi" | "detached" | "bungalow";
  listed: "yes" | "no" | "unsure";
  service: ServiceId;
  jobType: "full" | "repair" | "unsure"; // set by the server from the service
  currentMaterial: string;
  material?: Material; // new roofs only
  colour?: string;
  repairIssue?: string;
  flatSize?: string;
  gutterWork?: string;
  chimneys?: string;
  chimneyScope?: string;
  solarSize?: string;
  notes?: string; // "something else" jobs
  urgency: "urgent" | "3-months" | "pricing";
  name: string;
  phone: string;
  email: string;
  consent: boolean;
}

export type Score = "hot" | "warm" | "not-a-fit";

export interface LeadPhoto {
  path: string; // Supabase Storage object path
  assessment?: {
    material: string;
    condition: string;
    affectedPercent: number | null;
    confidence: "low" | "medium" | "high";
    caveat: string;
  } | null; // null/absent = AI analysis wasn't available or didn't return anything usable; the photo itself is still there
}

export interface Lead extends QuoteInput {
  id: string;
  createdAt: string;
  roofAreaM2: number; // new roofs only, otherwise 0
  basis: string; // what the estimate assumes, e.g. "about 90 m² (estimated)"
  noPrice?: boolean; // "something else": needs a call or inspection
  roofSource: "solar-api" | "estimate" | "customer"; // customer: from their own measurements in "See your new roof go on"
  low: number;
  high: number;
  earliestStart: string;
  score: Score;
  status: "new" | "contacted" | "quoted" | "won" | "lost";
  inspectionBooked?: string;
  waitlist?: boolean; // taken while intake was paused
  consentAt: string; // when the customer ticked the consent box
  consentVersion: string; // which consent wording they saw
  photos?: LeadPhoto[]; // optional, added on the result screen after the estimate is shown
  // "See your new roof go on": the home the customer built in 3D (its shape, walls and, if they measured it, its size).
  house?: HouseSpec;
  // the price first shown, kept when their own measurements changed it
  priceBefore?: { low: number; high: number; roofAreaM2: number };
  // The homeowner's privacy pop-up choices (privacy, contact, aiPhotos, marketing) and the wording version they saw.
  // Absent on enquiries made before the pop-up existed.
  legal?: { version: string; at: string; consents: Record<string, boolean> };
}
