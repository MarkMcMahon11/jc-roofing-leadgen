// The manufacturers and quarries the D&G yards buy from: where their depot is, how goods travel, and typical lead times.
// "confirmed" = depot / works location checked against a public source (listed in `source`); otherwise it's an
// estimate to confirm with the rep — shown as such on screen. Coordinates are [lng, lat].
import type { PurchaseOrder } from "../types";

export type Manufacturer = {
  vendor: string; // matches Product.vendor / PurchaseOrder.vendor
  name: string;
  makes: string;
  depot: string;
  pos: [number, number];
  mode: "road" | "sea"; // sea = shipped to the UK, then by lorry
  color: string;
  confirmed: boolean;
  source?: string;
  local?: boolean;
};

export const MANUFACTURERS: Manufacturer[] = [
  { vendor: "Cupa Pizarras", name: "Cupa Pizarras", makes: "Spanish natural slate (Heavy 3 etc.)", depot: "Quarry at San Pedro de Trones, León, Spain — shipped by sea, then by lorry", pos: [-6.78, 42.39], mode: "sea", color: "#7c3aed", confirmed: true, source: "https://www.barbourproductsearch.info/natural-slate-heavy-3-prod873617.html" },
  { vendor: "Welsh Slate", name: "Welsh Slate", makes: "Welsh natural slate (Penrhyn)", depot: "Penrhyn Quarry, Bethesda, Gwynedd", pos: [-4.065, 53.165], mode: "road", color: "#475569", confirmed: true },
  { vendor: "Marley", name: "Marley", makes: "Concrete & clay tiles, ridge, dry-fix systems", depot: "Head office & works, Burton upon Trent", pos: [-1.65, 52.79], mode: "road", color: "#dc2626", confirmed: true, source: "https://letstalk.specificationonline.co.uk/company/marley" },
  { vendor: "Redland", name: "Redland (BMI)", makes: "Concrete tiles and fittings", depot: "Vandyke tile works, Leighton Buzzard", pos: [-0.65, 51.93], mode: "road", color: "#b45309", confirmed: true, source: "https://www.roofgiant.com/resources/files/iso-9001-certificate.pdf" },
  { vendor: "BSW Timber", name: "BSW Timber", makes: "Sawn & treated timber, battens, sarking, sheet", depot: "Dalbeattie sawmill", pos: [-3.83, 54.93], mode: "road", color: "#15803d", confirmed: true, source: "https://installers.bsw.co.uk/locations/dalbeattie", local: true },
  { vendor: "Klöber", name: "Klöber", makes: "Breathable membranes, vents, roof accessories", depot: "East Midlands Distribution Centre, Castle Donington", pos: [-1.33, 52.84], mode: "road", color: "#0891b2", confirmed: true, source: "https://www.barbourproductsearch.info/klober-comp102756.html" },
  { vendor: "IKO", name: "IKO", makes: "Roofing felt and torch-on membranes", depot: "Appley Bridge works, near Wigan", pos: [-2.72, 53.58], mode: "road", color: "#1d4ed8", confirmed: true, source: "https://ikogroup.co.uk/uk-manufacturing/" },
  { vendor: "Calder", name: "Calder (lead)", makes: "Rolled lead sheet and leadwork sundries", depot: "Team Valley Trading Estate, Gateshead", pos: [-1.6, 54.93], mode: "road", color: "#334155", confirmed: true, source: "https://buildingconservation.com/directory/calder-group" },
  { vendor: "Geocel", name: "Geocel", makes: "Sealants and adhesives", depot: "Plymouth (estimate — confirm with the rep)", pos: [-4.06, 50.38], mode: "road", color: "#9333ea", confirmed: false },
  { vendor: "Rawlins", name: "Rawlins", makes: "Nails and fixings", depot: "North West England (estimate — confirm with the rep)", pos: [-2.24, 53.48], mode: "road", color: "#a16207", confirmed: false },
  { vendor: "Burlington", name: "Burlington", makes: "Slate hooks and slating sundries", depot: "Kirkby-in-Furness, Cumbria (estimate — confirm)", pos: [-3.18, 54.23], mode: "road", color: "#0f766e", confirmed: false },
  { vendor: "FloPlast", name: "FloPlast", makes: "Plastic gutters and downpipes", depot: "Sittingbourne, Kent (estimate — confirm)", pos: [0.74, 51.35], mode: "road", color: "#2563eb", confirmed: false },
  { vendor: "Freefoam", name: "Freefoam", makes: "uPVC fascia, soffit and cladding", depot: "Northampton (estimate — confirm)", pos: [-0.89, 52.25], mode: "road", color: "#64748b", confirmed: false },
  { vendor: "Manthorpe", name: "Manthorpe", makes: "Roof ventilation", depot: "Ripley, Derbyshire (estimate — confirm)", pos: [-1.4, 53.05], mode: "road", color: "#ea580c", confirmed: false },
  { vendor: "Cure It", name: "Cure It", makes: "GRP flat roofing resin, mat and trims", depot: "Midlands (estimate — confirm)", pos: [-1.47, 52.92], mode: "road", color: "#be185d", confirmed: false },
  { vendor: "Hanson", name: "Hanson", makes: "Cement", depot: "Ribblesdale cement works, Clitheroe (estimate — confirm)", pos: [-2.38, 53.88], mode: "road", color: "#57534e", confirmed: false },
  { vendor: "Lyte", name: "Lyte", makes: "Ladders and access", depot: "Bridgend, South Wales (estimate — confirm)", pos: [-3.58, 51.51], mode: "road", color: "#0369a1", confirmed: false },
  { vendor: "Local quarry", name: "Local quarry", makes: "Sand and aggregates", depot: "Dumfries area", pos: [-3.58, 55.1], mode: "road", color: "#78716c", confirmed: false, local: true },
  { vendor: "Local reclaim", name: "Local reclaim", makes: "Reclaimed Scotch slate", depot: "Dumfries & Galloway", pos: [-3.7, 55.0], mode: "road", color: "#57534e", confirmed: false, local: true },
];

/** Manufacturers right on the doorstep that yards don't buy from yet — worth a call (cheaper haulage, shorter lead times). */
export const NEARBY: (Manufacturer & { why: string })[] = [
  { vendor: "Russell Roof Tiles", name: "Russell Roof Tiles", makes: "Concrete roof tiles and ridge", depot: "Halleaths, Lochmaben (one of three UK works)", pos: [-3.44, 55.127], mode: "road", color: "#b91c1c", confirmed: true, local: true, source: "https://scottishbrickhistory.co.uk/russell-roof-tile-ltd-halleaths-lochmaben-dumfriesshire", why: "Concrete tiles made about 9 miles from Dumfries — an alternative to tiles hauled up from England." },
  { vendor: "James Jones & Sons", name: "James Jones & Sons", makes: "Sawn construction timber", depot: "Lockerbie sawmill (flagship mill)", pos: [-3.33, 55.12], mode: "road", color: "#166534", confirmed: true, local: true, source: "https://www.scottishconstructionnow.com/articles/video-james-jones-sons-showcases-lockerbie-sawmill-at-open-day", why: "Second local timber source next to BSW Dalbeattie. Ask whether they supply roofing battens — not confirmed." },
];

export const manufacturerOf = (vendor: string) => MANUFACTURERS.find((m) => m.vendor === vendor);

export type InboundStage = "draft" | "ordered" | "confirmed" | "on_the_way" | "arrived" | "cancelled";
export function inboundStage(po: PurchaseOrder): InboundStage {
  if (po.status === "draft" || po.status === "cancelled") return po.status;
  if (po.status === "received") return "arrived";
  return po.stage ?? "ordered";
}
export const STAGE_LABEL: Record<InboundStage, string> = { draft: "Draft — not ordered yet", ordered: "Ordered", confirmed: "Confirmed by manufacturer", on_the_way: "On the road", arrived: "Arrived & booked in", cancelled: "Cancelled" };

/** Driving minutes for an HGV: slower than a car, plus the 45-minute break after each 4.5 h behind the wheel. */
export function lorryMinutes(carMinutes: number) {
  const drive = Math.round(carMinutes * 1.2);
  return drive + Math.max(0, Math.ceil(drive / 270) - 1) * 45;
}
