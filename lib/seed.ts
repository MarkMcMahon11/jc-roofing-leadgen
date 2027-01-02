import { randomBytes } from "crypto";
// Demo data for the open preview: 5 suppliers and 20 roofing companies in Dumfries & Galloway, each supplier with its own
// catalogue, 60 days of order history and live orders in every state (Demo 2).
// `compact` (Demo 1) builds the same thing for just Healeys, Cairn Campbell and one of Cairn's customers: every order is between
// the two companies, and the customer's quote request goes to Cairn Campbell only.
// Only Healeys Roofing Supplies and Cairn Campbell are real names; Cairn's jobs, customers, crew, vans and money are sample
// data. Every other company is
// made up and marked "(demo)": real names go in only once a company agrees to take part.
// Prices, stock levels and lead times are placeholders until each supplier gives real figures.
import { lineUnits } from "./biz/sitematerials";
import { applyDemoPhones, ensureStaff } from "./biz/staff";
import { placeOrHold } from "./biz/order-create";
import { jobPrefix } from "./format";
import type { Db, Movement, Order, OrderLine, Org, Product, User } from "./types";
import { autoDraft } from "./engine";
import { seedBiz } from "./seed-biz";
import { announceFeatures } from "./biz/features";
import { runAutomations } from "./biz/automate";
import { seedStatements } from "./biz/statements";
import { seedApplicants } from "./biz/recruit";
import { seedPosts } from "./biz/posts";
import { demoMode } from "./session";

export const SUPPLIER_ID = "healeys";

type SupplierSpec = { id: string; name: string; short: string; town: string; color: string; accent?: string; code: string; volume: number; categories?: string[]; priceFactor: number };
const SUPPLIERS: SupplierSpec[] = [
  { id: SUPPLIER_ID, name: "Healeys Roofing Supplies", short: "Healeys", town: "Dumfries", color: "#1d4fa0", accent: "#d42027", code: "HR", volume: 1, priceFactor: 1 },
  { id: "nithside", name: "Nithside Roofing Supplies (demo)", short: "Nithside", town: "Dumfries", color: "#9a3412", code: "NR", volume: 0.7, priceFactor: 1.04, categories: ["Slates & tiles", "Ridge & verge", "Membranes & felt", "Leadwork", "Fixings", "Ventilation"] },
  { id: "solwaybm", name: "Solway Builders Merchants (demo)", short: "Solway BM", town: "Annan", color: "#0e7490", code: "SB", volume: 0.6, priceFactor: 0.97, categories: ["Timber", "Rainwater & roofline", "Mortar & sundries", "Membranes & felt", "Fixings", "Slates & tiles"] },
  { id: "gallowaytr", name: "Galloway Timber & Roofing (demo)", short: "Galloway T&R", town: "Castle Douglas", color: "#854d0e", code: "GT", volume: 0.5, priceFactor: 1.06, categories: ["Timber", "Slates & tiles", "Ridge & verge", "Flat roofing (GRP)", "Fixings", "Leadwork"] },
  { id: "annandale", name: "Annandale Building Supplies (demo)", short: "Annandale", town: "Lockerbie", color: "#6b21a8", code: "AB", volume: 0.4, priceFactor: 1.01, categories: ["Timber", "Rainwater & roofline", "Mortar & sundries", "Flat roofing (GRP)", "Ventilation", "Membranes & felt"] },
];

// id, name, short, town, preferred supplier, size (relative order volume)
const ROOFER_SPECS: [string, string, string, string, string, number][] = [
  ["cairn", "Cairn Campbell", "Cairn Campbell", "Dumfries", SUPPLIER_ID, 1.5],
  ["solway", "Solway Roofing (demo)", "Solway", "Annan", SUPPLIER_ID, 1.1],
  ["nith", "Nithsdale Slaters (demo)", "Nithsdale", "Thornhill", SUPPLIER_ID, 1],
  ["criffel", "Criffel Roofing (demo)", "Criffel", "New Abbey", "nithside", 0.8],
  ["lochar", "Lochar Roofing (demo)", "Lochar", "Dumfries", SUPPLIER_ID, 1.2],
  ["caerlaverock", "Caerlaverock Slaters (demo)", "Caerlaverock", "Glencaple", "nithside", 0.6],
  ["moffat", "Moffat Roofing Co (demo)", "Moffat Roofing", "Moffat", "annandale", 0.7],
  ["kirkcud", "Kirkcudbright Roofing (demo)", "Kirkcudbright", "Kirkcudbright", "gallowaytr", 0.9],
  ["stranraer", "Stranraer Roof Services (demo)", "Stranraer", "Stranraer", "gallowaytr", 0.8],
  ["cree", "Cree Valley Slaters (demo)", "Cree Valley", "Newton Stewart", "gallowaytr", 0.6],
  ["lockerbie", "Lockerbie Roof Care (demo)", "Lockerbie Roof", "Lockerbie", "annandale", 0.7],
  ["urr", "Urr Valley Roofing (demo)", "Urr Valley", "Dalbeattie", "gallowaytr", 0.5],
  ["border", "Border Roofline (demo)", "Border", "Gretna", "solwaybm", 0.9],
  ["scaur", "Scaur Water Roofing (demo)", "Scaur Water", "Penpont", "nithside", 0.4],
  ["esk", "Esk Roofing (demo)", "Esk", "Langholm", "annandale", 0.5],
  ["crawick", "Crawick Slaters (demo)", "Crawick", "Sanquhar", "nithside", 0.4],
  ["machars", "Machars Roofing (demo)", "Machars", "Wigtown", "gallowaytr", 0.5],
  ["ken", "Ken Valley Roofing (demo)", "Ken Valley", "New Galloway", "gallowaytr", 0.3],
  ["annanwater", "Annan Water Roofing (demo)", "Annan Water", "Annan", "solwaybm", 0.8],
  ["fleet", "Fleet Valley Roofing (demo)", "Fleet Valley", "Gatehouse of Fleet", "gallowaytr", 0.4],
];
/** Cairn Campbell's blue (his company is blue and white). */
export const CAIRN_BLUE = "#0b5394";
/** Roofers with their own job-reference prefix (CC-512); the rest use the first letters of their id. */
const ROOFER_CODE: Record<string, string> = { cairn: "CC" };
const ROOFER_COLORS = [CAIRN_BLUE, "#1d4ed8", "#7c3aed", "#0e7490", "#be185d", "#4d7c0f", "#c2410c", "#0369a1", "#a21caf", "#15803d", "#b45309", "#4338ca", "#9f1239", "#047857", "#7e22ce", "#1e3a8a", "#92400e", "#0f766e", "#86198f", "#3f6212"];

/** Sample public liability insurance for the demo roofing companies (made up, already checked, 10 months left), so
 *  homeowners can be matched with them. Companies that join through /start enter their own (lib/biz/protections.ts). */
export const sampleLiability = (now: number) => ({ insurer: "Sample insurer (demo)", cover: 5, expires: new Date(now + 300 * 86_400_000).toISOString().slice(0, 10), updatedAt: new Date(now).toISOString(), checkedAt: new Date(now).toISOString(), checkedBy: "mark" });

type RooferSpec = (typeof ROOFER_SPECS)[number];
const orgsFor = (sups: SupplierSpec[], roofs: RooferSpec[], now: number): Org[] => [
  { id: "rooflink", kind: "platform", name: "D&G Roof Network", short: "D&G Roof Network", town: "Dumfries", phone: "", color: "#17202b" },
  ...sups.map((s): Org => ({ id: s.id, kind: "supplier", name: s.name, short: s.short, town: s.town, phone: "", color: s.color, ...(s.accent ? { accent: s.accent } : {}), code: s.code })),
  // colour by place in the full list, so a company looks the same in both demos
  ...roofs.map(([id, name, short, town, preferred]): Org => ({ id, kind: "roofer", name, short, town, phone: "", color: ROOFER_COLORS[ROOFER_SPECS.findIndex((x) => x[0] === id) % ROOFER_COLORS.length], preferred, trusted: [preferred], ...(ROOFER_CODE[id] ? { code: ROOFER_CODE[id] } : {}), liability: sampleLiability(now) })),
];

// Healeys keeps its short user ids (h-manager…); everyone else is `${orgId}-${role}`.
const uid = (org: string, role: string) => (org === SUPPLIER_ID ? `h-${role}` : `${org}-${role}`);
const usersFor = (sups: SupplierSpec[], roofs: RooferSpec[]): User[] => [
  { id: "mark", orgId: "rooflink", name: "Mark (system owner)", role: "platform" },
  ...sups.flatMap((s) => ([["manager", "Yard manager"], ["counter", "Counter staff"], ["yard", "Yard picker"], ["driver", "Delivery driver"]] as const).map(([role, n]): User => ({ id: uid(s.id, role), orgId: s.id, name: n, role }))),
  ...roofs.flatMap(([id, , short]) => ([["owner", "owner"], ["office", "office"], ["crew", "squad leader"]] as const).map(([role, n]): User => ({ id: uid(id, role), orgId: id, name: `${short} ${n}`, role }))),
];
/** Which demo user opens when someone clicks a company: its owner / manager. */
export const DEFAULT_USER = (orgId: string, kind: Org["kind"]) => uid(orgId, kind === "supplier" ? "manager" : kind === "roofer" ? "owner" : "platform");

// sku, name, category, unit, price, location, minLevel, leadDays, restockPack, vendor, demand per working day, end stock
type Spec = [string, string, string, string, number, string, number, number, number, string, number, number];
const SPECS: Spec[] = [
  ["SL-SP-5025", "Spanish slate 500×250 (natural, heavy)", "Slates & tiles", "slate", 1.15, "Bay A1", 2000, 14, 1000, "Cupa Pizarras", 260, 5200],
  ["SL-SP-4025", "Spanish slate 400×250", "Slates & tiles", "slate", 0.95, "Bay A2", 1000, 14, 1000, "Cupa Pizarras", 80, 2300],
  ["SL-WE-5025", "Welsh slate 500×250 (Penrhyn)", "Slates & tiles", "slate", 3.9, "Bay A3", 400, 21, 500, "Welsh Slate", 30, 260],
  ["SL-RECL", "Reclaimed Scotch slate (mixed sizes)", "Slates & tiles", "slate", 1.6, "Bay A4", 300, 30, 250, "Local reclaim", 25, 900],
  ["TL-MOD-SG", "Marley Modern tile, smooth grey", "Slates & tiles", "tile", 1.35, "Bay B1", 600, 7, 400, "Marley", 70, 1500],
  ["TL-R49-GR", "Redland 49 granular tile, rustic red", "Slates & tiles", "tile", 0.98, "Bay B2", 600, 7, 400, "Redland", 60, 380],
  ["RD-HR-GY", "Half-round ridge tile, grey", "Ridge & verge", "ridge", 6.2, "Bay B3", 40, 7, 20, "Marley", 6, 95],
  ["RD-DRY-6M", "Dry ridge kit, 6 m", "Ridge & verge", "kit", 58, "Shelf C1", 6, 10, 5, "Marley", 0.6, 14],
  ["VG-DRY-UNI", "Dry verge unit, universal (pair)", "Ridge & verge", "pair", 4.4, "Shelf C2", 30, 10, 25, "Marley", 3, 18],
  ["BT-2550-48", "Treated batten 25×50, 4.8 m", "Timber", "length", 4.6, "Rack T1", 150, 5, 50, "BSW Timber", 28, 420],
  ["BT-2538-48", "Treated batten 25×38, 4.8 m", "Timber", "length", 3.4, "Rack T2", 100, 5, 50, "BSW Timber", 10, 210],
  ["SK-15020", "Sarking board 150×20, 4.8 m", "Timber", "length", 6.9, "Rack T3", 120, 7, 60, "BSW Timber", 22, 330],
  ["TM-FASCIA", "Fascia board timber 200×25, 4.8 m", "Timber", "length", 14.5, "Rack T4", 20, 7, 10, "BSW Timber", 2, 45],
  ["MB-PERMO", "Klöber Permo air breathable membrane 1.5×50 m", "Membranes & felt", "roll", 118, "Shelf D1", 8, 10, 4, "Klöber", 1.2, 6],
  ["MB-1F", "Type 1F reinforced felt 1×20 m", "Membranes & felt", "roll", 24, "Shelf D2", 10, 7, 10, "IKO", 1.5, 40],
  ["MB-SBS", "Torch-on SBS cap sheet 1×8 m", "Membranes & felt", "roll", 52, "Shelf D3", 6, 10, 6, "IKO", 0.7, 16],
  ["LD-C4-150", "Lead code 4, 150 mm × 6 m", "Leadwork", "roll", 38, "Lead cage", 6, 7, 6, "Calder", 0.9, 22],
  ["LD-C4-300", "Lead code 4, 300 mm × 6 m", "Leadwork", "roll", 74, "Lead cage", 4, 7, 4, "Calder", 0.5, 9],
  ["LD-C5-450", "Lead code 5, 450 mm × 3 m", "Leadwork", "roll", 92, "Lead cage", 3, 10, 3, "Calder", 0.3, 1],
  ["LD-SEAL", "Lead sealant, 310 ml", "Leadwork", "tube", 8.5, "Shelf E1", 24, 5, 24, "Geocel", 3, 70],
  ["NL-CU-38", "Copper slate nails 38 mm, 1 kg", "Fixings", "kg", 16.5, "Shelf F1", 15, 5, 10, "Rawlins", 2.6, 31],
  ["NL-CU-32", "Copper slate nails 32 mm, 1 kg", "Fixings", "kg", 16, "Shelf F1", 8, 5, 10, "Rawlins", 0.8, 24],
  ["NL-GAL-65", "Galvanised clout nails 65 mm, 2.5 kg", "Fixings", "tub", 14, "Shelf F2", 10, 5, 6, "Rawlins", 1.1, 25],
  ["HK-SS-100", "Stainless slate hooks 100 mm (×1000)", "Fixings", "box", 46, "Shelf F3", 4, 10, 4, "Burlington", 0.4, 7],
  ["NL-ANNULAR", "Annular ring shank nails 50 mm, 1 kg", "Fixings", "kg", 7.2, "Shelf F2", 10, 5, 10, "Rawlins", 1.4, 28],
  ["GT-HR-112", "Half-round gutter 112 mm, 4 m, black", "Rainwater & roofline", "length", 13.8, "Rack G1", 30, 5, 20, "FloPlast", 4, 90],
  ["GT-UNION", "Gutter union bracket 112 mm, black", "Rainwater & roofline", "each", 3.1, "Shelf G2", 40, 5, 50, "FloPlast", 5, 120],
  ["DP-68-25", "Round downpipe 68 mm, 2.5 m, black", "Rainwater & roofline", "length", 9.4, "Rack G3", 20, 5, 20, "FloPlast", 2.5, 55],
  ["FS-UPVC-225", "uPVC fascia 225 mm, 5 m, white", "Rainwater & roofline", "length", 31, "Rack G4", 12, 7, 10, "Freefoam", 1.8, 24],
  ["SF-UPVC-300", "uPVC soffit 300 mm, 5 m, white", "Rainwater & roofline", "length", 26, "Rack G4", 12, 7, 10, "Freefoam", 1.4, 9],
  ["VN-EAVES", "Over-fascia eaves vent, 1 m", "Ventilation", "length", 2.7, "Shelf H1", 40, 7, 50, "Manthorpe", 4, 140],
  ["VN-TILE", "In-line tile vent, grey", "Ventilation", "each", 19.5, "Shelf H2", 6, 10, 6, "Manthorpe", 0.5, 14],
  ["GR-RESIN", "GRP roofing resin, 20 kg", "Flat roofing (GRP)", "tub", 118, "Shelf J1", 5, 7, 4, "Cure It", 0.6, 11],
  ["GR-TOPCT", "GRP topcoat, dark grey, 10 kg", "Flat roofing (GRP)", "tub", 92, "Shelf J1", 3, 7, 4, "Cure It", 0.35, 6],
  ["GR-MAT450", "Chopped strand mat 450 g, 1×50 m", "Flat roofing (GRP)", "roll", 84, "Shelf J2", 3, 7, 2, "Cure It", 0.3, 2],
  ["GR-TRIM", "GRP drip trim A200, 3 m", "Flat roofing (GRP)", "length", 8.9, "Rack J3", 30, 7, 25, "Cure It", 3, 75],
  ["OSB3-18", "OSB3 board 18 mm 2440×1220", "Timber", "sheet", 29, "Rack T5", 15, 5, 10, "BSW Timber", 1.6, 34],
  ["CM-25", "Cement, 25 kg bag", "Mortar & sundries", "bag", 7.4, "Shed K1", 30, 3, 40, "Hanson", 4, 85],
  ["SD-BULK", "Building sand, bulk bag", "Mortar & sundries", "bag", 52, "Yard K2", 4, 3, 4, "Local quarry", 0.6, 9],
  ["SK-SAFETY", "Roof ladder hook-on, 4.6 m (hire)", "Mortar & sundries", "each", 25, "Shed K3", 2, 14, 1, "Lyte", 0, 4],
];

// Typical bundles roofers order together (sku, qty per order) — used to generate believable history.
const KITS: [string, number][][] = [
  [["SL-SP-5025", 1200], ["BT-2550-48", 60], ["NL-CU-38", 6], ["MB-PERMO", 2], ["RD-HR-GY", 12], ["CM-25", 4]],
  [["SL-SP-5025", 600], ["SK-15020", 40], ["NL-CU-38", 3], ["LD-C4-150", 2], ["LD-SEAL", 4]],
  [["TL-MOD-SG", 450], ["BT-2538-48", 40], ["MB-1F", 3], ["VG-DRY-UNI", 12], ["RD-DRY-6M", 1], ["NL-ANNULAR", 3]],
  [["TL-R49-GR", 300], ["BT-2538-48", 20], ["RD-HR-GY", 8], ["CM-25", 3], ["SD-BULK", 1]],
  [["GT-HR-112", 10], ["GT-UNION", 10], ["DP-68-25", 4], ["FS-UPVC-225", 6], ["SF-UPVC-300", 4], ["VN-EAVES", 12]],
  [["GR-RESIN", 2], ["GR-TOPCT", 1], ["GR-MAT450", 1], ["GR-TRIM", 8], ["OSB3-18", 8]],
  [["LD-C4-150", 2], ["LD-C4-300", 1], ["LD-SEAL", 3], ["NL-CU-32", 2], ["SL-RECL", 120]],
  [["SL-WE-5025", 250], ["HK-SS-100", 1], ["NL-CU-38", 2], ["LD-C5-450", 1]],
  [["MB-SBS", 4], ["MB-1F", 2], ["NL-GAL-65", 2], ["TM-FASCIA", 3], ["VN-TILE", 2]],
];

/** Small deterministic PRNG so every fresh demo looks the same. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STREETS = ["Annan Road, Dumfries", "Lockerbie Road, Dumfries", "High Street, Moffat", "Church Street, Castle Douglas", "Kirkpatrick Fleming", "Moffat Road, Lockerbie", "Drumlanrig Street, Thornhill", "King Street, Castle Douglas", "Queensberry Street, Annan", "St Michael Street, Dumfries", "Mill Road, Dalbeattie", "Main Street, Gretna", "Victoria Street, Newton Stewart", "George Street, Stranraer", "High Street, Kirkcudbright", "Main Street, Sanquhar"];

const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);
const DAY = 86_400_000;

/** Demo 1 is `compact`: only Healeys, Cairn Campbell and one customer. */
export type SeedOptions = { compact?: boolean };
export const COMPACT_ROOFER = "cairn";

export function seedDb(now: number, opts: SeedOptions = {}): Db {
  const compact = !!opts.compact;
  const SUPS = compact ? SUPPLIERS.filter((s) => s.id === SUPPLIER_ID) : SUPPLIERS;
  const ROOFS = compact ? ROOFER_SPECS.filter((x) => x[0] === COMPACT_ROOFER) : ROOFER_SPECS;
  // Demo 1: Cairn Campbell's own orders, under the Healeys story's names (Demo 2 shares them out across the network)
  const R = (rooferId: string) => (compact ? COMPACT_ROOFER : rooferId);
  const pickRef = (network: string, demo1: string) => (compact ? demo1 : network);
  const r = rng(20261005);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const products: Product[] = SUPS.flatMap((s) =>
    SPECS.filter((sp) => !s.categories || s.categories.includes(sp[2])).map(([sku, name, category, unit, price, location, minLevel, leadDays, restockPack, vendor]) => ({
      sku, supplierId: s.id, name, category, unit, price: Math.round(price * s.priceFactor * 100) / 100, location, minLevel: Math.max(0, Math.round(minLevel * s.volume)), leadDays, restockPack, vendor, active: true,
    })),
  );
  const has = (sup: string, sku: string) => products.some((p) => p.supplierId === sup && p.sku === sku);
  const movements: Movement[] = [];
  const orders: Order[] = [];
  let orderNo = 1000;
  let idNo = 1;
  const nid = (p: string) => `${p}${(idNo++).toString(36)}`;
  const crewOf = (org: string) => uid(org, "crew");
  const codeOf = (sup: string) => SUPPLIERS.find((s) => s.id === sup)!.code;

  // Roofers who usually buy from each supplier (weighted by size), plus everyone else occasionally.
  const pool = (sup: string) => {
    const own = ROOFS.filter((x) => x[4] === sup);
    return () => {
      const list = own.length && r() < 0.75 ? own : ROOFS;
      const total = list.reduce((t, x) => t + x[5], 0);
      let n = r() * total;
      for (const x of list) if ((n -= x[5]) <= 0) return x[0];
      return list[0][0];
    };
  };

  // ---- 60 days of completed orders per supplier ----
  for (const s of SUPS) {
    const whoOrders = pool(s.id);
    const kits = KITS.map((k) => k.filter(([sku]) => has(s.id, sku))).filter((k) => k.length >= 2);
    for (let d = 60; d >= 1; d--) {
      const day = now - d * DAY;
      const wd = new Date(day).getUTCDay();
      if (wd === 0) continue; // Sundays closed
      const n = Math.round((wd === 6 ? 1 : 2 + r() * 3) * (compact ? 0.35 : s.volume)); // Demo 1: one roofer's share of the yard, ~1–2 orders a day
      for (let i = 0; i < n; i++) {
        const roofer = whoOrders();
        // Later weeks lean towards the slate kit so the demo shows rising slate demand.
        const kit = d < 18 && r() < 0.35 && kits[0] ? kits[0] : pick(kits);
        const scale = 0.6 + r() * 0.9;
        const lines: OrderLine[] = kit.map(([sku, q]) => {
          const qty = Math.max(1, Math.round((q * scale) / (q >= 100 ? 50 : 1)) * (q >= 100 ? 50 : 1));
          return { sku, qty, picked: qty, pickedBy: uid(s.id, "yard"), received: qty };
        });
        const at = new Date(day + (7 + r() * 8) * 3_600_000).toISOString();
        const deliveredAt = new Date(Math.min(Date.parse(at) + (2 + r() * 20) * 3_600_000, now - 3_600_000)).toISOString(); // never in the future
        const collect = r() < 0.25;
        const id = `${s.code}-${++orderNo}`;
        orders.push({
          id, supplierId: s.id, rooferId: roofer, placedBy: crewOf(roofer), channel: r() < 0.7 ? "app" : "phone",
          jobRef: `${jobPrefix({ id: roofer, code: ROOFER_CODE[roofer] })}-${200 + Math.floor(r() * 300)}`, siteAddress: `${1 + Math.floor(r() * 90)} ${pick(STREETS)}`,
          fulfilment: collect ? "collect" : "delivery", neededBy: ymd(Date.parse(deliveredAt)), window: "any", notes: "",
          status: collect ? "collected" : "delivered", lines,
          events: [
            { at, by: crewOf(roofer), kind: "submitted", text: "Order placed" },
            { at: deliveredAt, by: uid(s.id, collect ? "counter" : "driver"), kind: collect ? "collected" : "delivered", text: collect ? "Collected from the yard" : "Delivered to site" },
          ],
          createdAt: at, updatedAt: deliveredAt, podName: collect ? undefined : "Site foreman",
          receipt: { at: deliveredAt, by: crewOf(roofer), allGood: true },
        });
        for (const l of lines) movements.push({ id: nid("m"), at: deliveredAt, supplierId: s.id, sku: l.sku, qty: -l.qty, kind: "dispatch", ref: id, by: uid(s.id, "yard") });
      }
    }
  }

  // ---- live orders ----
  const live = (o: Partial<Order> & { supplierId?: string; rooferId: string; lines: OrderLine[]; status: Order["status"]; hoursAgo: number }) => {
    const sup = o.supplierId ?? SUPPLIER_ID;
    const created = new Date(now - o.hoursAgo * 3_600_000).toISOString();
    const id = `${codeOf(sup)}-${++orderNo}`;
    const { hoursAgo: _h, ...rest } = o;
    void _h;
    const order: Order = {
      id, supplierId: sup, placedBy: crewOf(o.rooferId), channel: "app", jobRef: "", siteAddress: "", fulfilment: "delivery",
      neededBy: ymd(now + DAY), window: "am", notes: "", events: [{ at: created, by: o.placedBy ?? crewOf(o.rooferId), kind: "submitted", text: "Order placed" }],
      createdAt: created, updatedAt: created, ...rest,
    };
    orders.push(order);
    if (order.status === "dispatched") for (const l of order.lines) movements.push({ id: nid("m"), at: new Date(now - 1.5 * 3_600_000).toISOString(), supplierId: sup, sku: l.sku, qty: -(l.picked ?? l.qty), kind: "dispatch", ref: id, by: uid(sup, "driver") });
    return order;
  };

  // Healeys: a hand-written story with one order in every state (used when showing Healeys the demo).
  live({ rooferId: "cairn", status: "submitted", hoursAgo: 0.2, jobRef: "CC-512 Re-slate", siteAddress: "14 Annan Road, Dumfries", neededBy: ymd(now + DAY), window: "am",
    notes: "Crane off-load please, narrow lane", lines: [{ sku: "SL-SP-5025", qty: 1500 }, { sku: "BT-2550-48", qty: 70 }, { sku: "NL-CU-38", qty: 8 }, { sku: "MB-PERMO", qty: 3 }, { sku: "RD-HR-GY", qty: 14 }] });
  live({ rooferId: R("nith"), status: "submitted", hoursAgo: 1.4, channel: "phone", placedBy: "h-counter", jobRef: pickRef("Farmhouse porch", "CC-514 Porch roof"), siteAddress: "Drumlanrig Street, Thornhill", neededBy: ymd(now), window: "pm",
    notes: pickRef("Phoned in by owner", "Phoned in by Cairn Campbell's office"), lines: [{ sku: "LD-C4-150", qty: 2 }, { sku: "LD-SEAL", qty: 3 }, { sku: "SL-RECL", qty: 80 }] });
  const acc = live({ rooferId: R("solway"), status: "accepted", hoursAgo: 3, jobRef: pickRef("SR-88 Gutters", "CC-511 Gutters"), siteAddress: "22 Queensberry Street, Annan", neededBy: ymd(now + DAY), window: "any",
    lines: [{ sku: "GT-HR-112", qty: 12 }, { sku: "GT-UNION", qty: 12 }, { sku: "DP-68-25", qty: 4 }, { sku: "FS-UPVC-225", qty: 8 }, { sku: "SF-UPVC-300", qty: 8 }] });
  acc.events.push({ at: new Date(now - 2.5 * 3_600_000).toISOString(), by: "h-counter", kind: "accepted", text: "Order accepted" });
  const pk = live({ rooferId: "cairn", status: "picking", hoursAgo: 20, jobRef: "CC-509 Flat roof", siteAddress: "3 Mill Road, Dalbeattie", neededBy: ymd(now), window: "pm",
    lines: [{ sku: "GR-RESIN", qty: 3, picked: 3, pickedBy: "h-yard" }, { sku: "GR-TOPCT", qty: 2 }, { sku: "GR-MAT450", qty: 1 }, { sku: "GR-TRIM", qty: 10 }, { sku: "OSB3-18", qty: 10, picked: 10, pickedBy: "h-yard" }] });
  pk.events.push({ at: new Date(now - 19 * 3_600_000).toISOString(), by: "h-counter", kind: "accepted", text: "Order accepted" }, { at: new Date(now - 2 * 3_600_000).toISOString(), by: "h-yard", kind: "picking", text: "Picking started" });
  const sub = live({ rooferId: R("nith"), status: "picking", hoursAgo: 26, jobRef: pickRef("Church roof repair", "CC-510 Church roof repair"), siteAddress: "St Michael Street, Dumfries", neededBy: ymd(now + 2 * DAY), window: "am",
    lines: [{ sku: "SL-WE-5025", qty: 300, picked: 260, pickedBy: "h-yard", sub: { sku: "SL-SP-5025", qty: 40, status: "proposed", note: "Only 260 Welsh in the yard — 40 Spanish heavy to finish the back slope?" } }, { sku: "HK-SS-100", qty: 1, picked: 1, pickedBy: "h-yard" }] });
  sub.events.push({ at: new Date(now - 4 * 3_600_000).toISOString(), by: "h-yard", kind: "sub", text: "Substitute proposed for Welsh slate 500×250 — waiting for roofer" });
  const rdy = live({ rooferId: R("solway"), status: "ready", hoursAgo: 22, fulfilment: "collect", jobRef: pickRef("SR-91 Chimney", "CC-508 Chimney"), siteAddress: "Collect from yard", neededBy: ymd(now), window: "am",
    lines: [{ sku: "LD-C4-300", qty: 1, picked: 1 }, { sku: "CM-25", qty: 4, picked: 4 }, { sku: "SD-BULK", qty: 1, picked: 1 }] });
  rdy.events.push({ at: new Date(now - 3 * 3_600_000).toISOString(), by: "h-yard", kind: "ready", text: "Ready for collection — Bay K" });
  const out = live({ rooferId: "cairn", status: "dispatched", hoursAgo: 28, jobRef: "CC-506 Tile roof", siteAddress: "41 Moffat Road, Lockerbie", neededBy: ymd(now), window: "am", van: "Van 1",
    lines: [{ sku: "TL-MOD-SG", qty: 500, picked: 500 }, { sku: "BT-2538-48", qty: 40, picked: 40 }, { sku: "VG-DRY-UNI", qty: 14, picked: 14 }, { sku: "RD-DRY-6M", qty: 1, picked: 1 }] });
  out.events.push({ at: new Date(now - 1.5 * 3_600_000).toISOString(), by: "h-driver", kind: "dispatched", text: "Out for delivery on Van 1" });

  // Every other supplier: a few live orders in random states.
  const STATES: Order["status"][] = ["submitted", "submitted", "accepted", "picking", "ready", "dispatched"];
  for (const s of SUPS.filter((x) => x.id !== SUPPLIER_ID)) {
    const whoOrders = pool(s.id);
    const kits = KITS.map((k) => k.filter(([sku]) => has(s.id, sku))).filter((k) => k.length >= 2);
    for (const status of STATES) {
      const roofer = whoOrders();
      const started = ["picking", "ready", "dispatched"].includes(status);
      const lines: OrderLine[] = pick(kits).map(([sku, q]) => {
        const qty = Math.max(1, Math.round((q * (0.5 + r())) / (q >= 100 ? 50 : 1)) * (q >= 100 ? 50 : 1));
        return started && (status !== "picking" || r() < 0.5) ? { sku, qty, picked: qty, pickedBy: uid(s.id, "yard") } : { sku, qty };
      });
      const o = live({ supplierId: s.id, rooferId: roofer, status, hoursAgo: status === "submitted" ? 0.3 + r() * 2 : 4 + r() * 30, jobRef: `${jobPrefix({ id: roofer, code: ROOFER_CODE[roofer] })}-${500 + Math.floor(r() * 99)}`,
        siteAddress: `${1 + Math.floor(r() * 90)} ${pick(STREETS)}`, neededBy: ymd(now + Math.floor(r() * 3) * DAY), window: pick(["am", "pm", "any"] as const), lines, fulfilment: status === "ready" && r() < 0.5 ? "collect" : "delivery", van: status === "dispatched" ? "Van 1" : undefined });
      if (o.fulfilment === "collect") o.siteAddress = "Collect from yard";
      if (status !== "submitted") o.events.push({ at: new Date(Date.parse(o.createdAt) + 3_600_000).toISOString(), by: uid(s.id, "counter"), kind: "accepted", text: "Order accepted" });
      if (status === "dispatched") o.events.push({ at: new Date(now - 1.5 * 3_600_000).toISOString(), by: uid(s.id, "driver"), kind: "dispatched", text: "Out for delivery on Van 1" });
    }
  }

  // A delivered order Cairn Campbell still has to check in, and one with a reported problem.
  const cairnDelivered = orders.filter((o) => o.status === "delivered" && o.rooferId === "cairn" && o.supplierId === SUPPLIER_ID);
  const last = cairnDelivered.at(-1);
  if (last) { last.receipt = undefined; last.updatedAt = new Date(now - 5 * 3_600_000).toISOString(); }
  const bad = compact ? cairnDelivered.at(-2) : orders.filter((o) => o.status === "delivered" && o.rooferId === "solway" && o.supplierId === SUPPLIER_ID).at(-1);
  if (bad) {
    bad.issue = { open: true, text: "2 ridge tiles cracked on arrival", at: new Date(now - 26 * 3_600_000).toISOString() };
    bad.receipt = { at: bad.issue.at, by: crewOf(bad.rooferId), allGood: false, note: bad.issue.text };
  }

  // ---- opening stock 61 days ago = target stock today + everything that went out (minus one mid-period restock) ----
  const open = now - 61 * DAY;
  const openings: Movement[] = [];
  for (const s of SUPS) {
    // Most items healthy; a few deliberately low/out so the reorder screens have work.
    const low = s.id === SUPPLIER_ID ? { "MB-PERMO": 0.5, "LD-C5-450": 0.6, "SF-UPVC-300": 0.7, "GR-MAT450": 0.8 } as Record<string, number>
      : Object.fromEntries(products.filter((p) => p.supplierId === s.id).filter((_, i) => i % 7 === 3 || r() < 0.08).map((p) => [p.sku, 0.4 + r() * 0.5])); // ≥2 low items per supplier
    for (const p of products.filter((x) => x.supplierId === s.id)) {
      const mine = movements.filter((m) => m.supplierId === s.id && m.sku === p.sku && m.kind === "dispatch");
      const outQty = mine.reduce((t, m) => t - m.qty, 0);
      const point = Math.max(p.minLevel, Math.ceil((outQty / 60) * (p.leadDays + 7)));
      const end = s.id === SUPPLIER_ID && p.sku === "SL-WE-5025" ? 260 : Math.round(point * (low[p.sku] ?? 2.2 + ((p.sku.length * 7) % 10) / 10)); // 260 Welsh = the short pick in Healeys' story
      const outAfter = mine.filter((m) => Date.parse(m.at) >= now - 30 * DAY).reduce((t, m) => t - m.qty, 0);
      const restock = outQty > end * 2 ? Math.min(Math.round(outQty / 2 / p.restockPack) * p.restockPack, Math.floor((end + outAfter) / p.restockPack) * p.restockPack) : 0;
      openings.push({ id: nid("m"), at: new Date(open).toISOString(), supplierId: s.id, sku: p.sku, qty: end + outQty - restock, kind: "opening", by: uid(s.id, "manager"), note: "Opening stock count" });
      if (restock) movements.push({ id: nid("m"), at: new Date(now - 30 * DAY).toISOString(), supplierId: s.id, sku: p.sku, qty: restock, kind: "receive", ref: "PO-1990", by: uid(s.id, "yard"), note: "Delivery from manufacturer" });
    }
  }

  const db: Db = {
    version: 1, rev: 0, seededAt: new Date(now).toISOString(), orgs: orgsFor(SUPS, ROOFS, now), users: usersFor(SUPS, ROOFS), products, movements: [...openings, ...movements], orders,
    purchaseOrders: [
      // Coming in from manufacturers: two lorries on the road, one shipment at sea, one confirmed, one just ordered
      { id: "PO-2001", supplierId: SUPPLIER_ID, vendor: "Klöber", lines: [{ sku: "MB-PERMO", qty: 8 }], status: "sent", stage: "on_the_way", createdAt: new Date(now - 3 * DAY).toISOString(), confirmedAt: new Date(now - 2 * DAY).toISOString(), dispatchedAt: new Date(now - 100 * 60_000).toISOString(), haulier: "Pallet network", expectedAt: ymd(now), by: uid(SUPPLIER_ID, "manager") },
      { id: "PO-2002", supplierId: SUPPLIER_ID, vendor: "Welsh Slate", lines: [{ sku: "SL-WE-5025", qty: 1000 }], status: "sent", stage: "on_the_way", createdAt: new Date(now - 6 * DAY).toISOString(), confirmedAt: new Date(now - 4 * DAY).toISOString(), dispatchedAt: new Date(now - 140 * 60_000).toISOString(), haulier: "Quarry haulage", expectedAt: ymd(now), by: uid(SUPPLIER_ID, "manager") },
      { id: "PO-2003", supplierId: SUPPLIER_ID, vendor: "Cupa Pizarras", lines: [{ sku: "SL-SP-5025", qty: 4000 }, { sku: "SL-SP-4025", qty: 2000 }], status: "sent", stage: "on_the_way", createdAt: new Date(now - 10 * DAY).toISOString(), confirmedAt: new Date(now - 8 * DAY).toISOString(), dispatchedAt: new Date(now - 2 * DAY).toISOString(), expectedAt: ymd(now + 3 * DAY), by: uid(SUPPLIER_ID, "manager") },
      { id: "PO-2004", supplierId: SUPPLIER_ID, vendor: "Marley", lines: [{ sku: "TL-MOD-SG", qty: 800 }, { sku: "RD-HR-GY", qty: 40 }, { sku: "VG-DRY-UNI", qty: 50 }], status: "sent", stage: "confirmed", createdAt: new Date(now - 2 * DAY).toISOString(), confirmedAt: new Date(now - DAY).toISOString(), expectedAt: ymd(now + 2 * DAY), by: uid(SUPPLIER_ID, "manager") },
      { id: "PO-2005", supplierId: SUPPLIER_ID, vendor: "BSW Timber", lines: [{ sku: "BT-2550-48", qty: 200 }, { sku: "SK-15020", qty: 120 }], status: "sent", stage: "ordered", createdAt: new Date(now - 5 * 3_600_000).toISOString(), expectedAt: ymd(now + DAY), by: uid(SUPPLIER_ID, "manager") },
      // One lorry on the road to every other yard too
      ...SUPS.filter((s) => s.id !== SUPPLIER_ID).map((s, i) => ({ id: `PO-${2006 + i}`, supplierId: s.id, vendor: i % 2 ? "IKO" : "Marley", lines: [i % 2 ? { sku: "MB-1F", qty: 40 } : { sku: "TL-MOD-SG", qty: 600 }], status: "sent" as const, stage: "on_the_way" as const, createdAt: new Date(now - 4 * DAY).toISOString(), confirmedAt: new Date(now - 3 * DAY).toISOString(), dispatchedAt: new Date(now - (60 + i * 50) * 60_000).toISOString(), expectedAt: ymd(now), by: uid(s.id, "manager") })),
    ],
    notifications: [],
    customers: [], jobs: [], workers: [], timesheets: [], invoices: [], hires: [], leftovers: [], messages: [], legalAcceptances: [], dataRequests: [], homeowners: [], serviceRequests: [], heldOrders: [], moneyChecks: [], conversations: [], loginCodes: [], reminderTicks: [], vehicles: [], vanServices: [], fines: [], expenses: [], outsideSuppliers: [], outsideOrders: [], statements: [], applicants: [], posts: [], joinRequests: [], cisMonths: [],
    counters: { order: orderNo, po: 2005 + SUPS.length - 1, id: idNo },
  };
  seedBiz(db, now);
  const iso = (t: number) => new Date(t).toISOString();
  if (compact) {
    // Demo 1's customer: a homeowner in Dumfries who has asked Cairn Campbell for a quote to re-slate the roof
    db.homeowners.push({ id: "h_1", key: randomBytes(24).toString("base64url"), name: "Fiona Maxwell (demo)", phone: "07700 900111", email: "", address: "12 Annan Road", town: "Dumfries", createdAt: iso(now - 3 * 3_600_000) });
    db.serviceRequests.push({ id: "sr_1", token: `demo-${now.toString(36)}-a`, homeownerId: "h_1", kind: "quote", jobType: "reslate", town: "Dumfries", address: "12 Annan Road",
      description: "Slates keep slipping on the back slope and the roof is over 80 years old. Looking for a price to re-slate the whole roof.", createdAt: iso(now - 3 * 3_600_000), status: "open",
      offers: [{ rooferId: COMPACT_ROOFER, status: "sent" }], timeline: [{ at: iso(now - 3 * 3_600_000), text: "Quote request sent to 1 verified roofer" }] });
  } else {
    // Homeowner side: two sample enquiries waiting for Cairn Campbell (and one other roofer), so the demo shows the flow
    const others = db.orgs.filter((o) => o.kind === "roofer" && o.id !== "cairn").slice(0, 2).map((o) => o.id);
    db.homeowners.push(
      { id: "h_1", key: randomBytes(24).toString("base64url"), name: "Fiona Maxwell (demo)", phone: "07700 900111", email: "", address: "12 Annan Road", town: "Dumfries", createdAt: iso(now - 50 * 60_000) },
      { id: "h_2", key: randomBytes(24).toString("base64url"), name: "Alan Kerr (demo)", phone: "07700 900222", email: "", address: "4 High Street", town: "Lockerbie", createdAt: iso(now - 26 * 3_600_000) },
    );
    db.serviceRequests.push(
      { id: "sr_1", token: `demo-${now.toString(36)}-a`, homeownerId: "h_1", kind: "emergency", jobType: "insurance", town: "Dumfries", address: "12 Annan Road", description: "Water coming through the bedroom ceiling after last night's wind — a few slates gone at the front.", createdAt: iso(now - 40 * 60_000), status: "open",
        offers: [{ rooferId: "cairn", status: "sent" }, ...others.slice(0, 1).map((rooferId) => ({ rooferId, status: "sent" as const }))], timeline: [{ at: iso(now - 40 * 60_000), text: "Emergency request sent to 2 verified roofers" }] },
      { id: "sr_2", token: `demo-${now.toString(36)}-b`, homeownerId: "h_2", kind: "quote", jobType: "chimney", town: "Lockerbie", address: "4 High Street", description: "Chimney needs repointing and the flashing looks loose.", createdAt: iso(now - 26 * 3_600_000), status: "open",
        offers: [{ rooferId: "cairn", status: "sent" }, ...others.map((rooferId) => ({ rooferId, status: "sent" as const }))], timeline: [{ at: iso(now - 26 * 3_600_000), text: "Quote request sent to 3 verified roofers" }] },
    );
  }
  // Messages: Cairn Campbell's office and Healeys about a delivery (both demos); in Demo 1, the customer writing to Cairn Campbell.
  // The last message in each is unread by the other side, so the inbox shows how it works.
  {
    const cairnP = { kind: "org" as const, id: "cairn" }, hP = { kind: "org" as const, id: SUPPLIER_ID };
    const t = (mins: number) => iso(now - mins * 60_000);
    db.conversations.push({ id: "cv_1", a: cairnP, b: hP, updatedAt: t(90), seen: { "org:cairn": t(90), [`org:${SUPPLIER_ID}`]: t(100) }, messages: [
      { id: "msg_1", at: t(120), from: cairnP, by: "cairn-office", name: "Cairn Campbell office", text: "Hi Josh, the CC-512 re-slate at 14 Annan Road: the lane's narrow, so could the driver come in from the Lockerbie Road end with the crane wagon?" },
      { id: "msg_2", at: t(100), from: hP, by: uid(SUPPLIER_ID, "counter"), name: "Josh", text: "No problem, I've put it on the docket for Rab. He'll ring you 20 minutes before he gets there." },
      { id: "msg_3", at: t(90), from: cairnP, by: "cairn-office", name: "Cairn Campbell office", text: "Perfect, thanks Josh." },
    ] });
    db.notifications.push({ id: "nf_msg_1", at: t(90), orgId: SUPPLIER_ID, roles: ["manager", "counter"], text: "💬 Cairn Campbell: Perfect, thanks Josh.", href: "/s/inbox?c=cv_1", level: "info", readBy: [] });
    if (compact) {
      const homeP = { kind: "home" as const, id: "h_1" };
      db.conversations.push({ id: "cv_2", a: homeP, b: cairnP, updatedAt: t(170), seen: { "home:h_1": t(170) }, messages: [
        { id: "msg_4", at: t(170), from: homeP, by: "h_1", name: "Fiona Maxwell", text: "Hi, I sent my request for the re-slate. Is there a morning that suits for someone to come and look at the roof? I'm in every day after 10." },
      ] });
      db.notifications.push({ id: "nf_msg_2", at: t(170), orgId: "cairn", roles: ["owner", "office"], text: "💬 Fiona Maxwell: Hi, I sent my request for the re-slate. Is there a morning that suits…", href: "/r/inbox?c=cv_2", level: "info", readBy: [] });
    }
  }
  // Site materials: most active jobs already have everything ordered (their list = what was ordered);
  // about one in three keeps the full list for its job type, so the demo shows a few sites running low.
  for (const r of db.orgs.filter((o) => o.kind === "roofer")) {
    db.jobs.filter((j) => j.rooferId === r.id && (j.status === "in_progress" || j.status === "booked")).forEach((j, i) => {
      if (i % 3 === 0) return;
      const got = new Map<string, number>();
      for (const o of db.orders.filter((x) => x.jobId === j.id && x.status !== "cancelled")) for (const l of o.lines) got.set(l.sku, (got.get(l.sku) ?? 0) + lineUnits(l));
      if (got.size) j.materials = [...got].map(([sku, qty]) => ({ sku, qty }));
    });
  }
  seedStatements(db, now); // last two months' trade statements, before the daily run would draft them
  db.statementsSeeded = true;
  if (demoMode()) seedApplicants(db, now); // sample people looking for work: never in a real company's data
  db.applicantsSeeded = true;
  if (demoMode()) seedPosts(db, now); // sample deals and news on the Network feed
  db.postsSeeded = true;
  runAutomations(db, now); // so the demo already shows chases, review requests and reminders in Messages
  announceFeatures(db, new Date(now).toISOString());
  for (const sp of SUPS) db.notifications.push({ id: `nf_${sp.id}_manufacturers`, at: new Date(now).toISOString(), orgId: sp.id, roles: ["manager", "counter", "yard"], text: "New: Manufacturers & inbound tracking — every lorry coming to your yard from Marley, Welsh Slate, Cupa, BSW and the rest on a live map, with what's on board, which bay it goes to and which roofers are waiting on it. Press “Lorry has left” when the manufacturer tells you, and the yard and waiting roofers are told.", href: "/s/manufacturers", level: "info", readBy: [] });
  for (const s of SUPS) autoDraft(db, s.id, now);
  ensureStaff(db); // named supplier teams (demo data)
  applyDemoPhones(db); // demo mobiles for signing in by text code
  db.staffNamed = true;
  // Money watch examples: Cairn's office asked for a big slate order (waits for the owner), Healeys wrote off damaged stock
  {
    const cairn = db.orgs.find((o) => o.id === "cairn"), hs = db.orgs.find((o) => o.id === SUPPLIER_ID), office = db.users.find((u) => u.id === "cairn-office");
    const slate = db.products.find((p) => p.supplierId === SUPPLIER_ID && p.sku === "SL-SP-5025");
    const job = db.jobs.find((j) => j.rooferId === "cairn" && (j.status === "booked" || j.status === "quoted"));
    if (cairn && hs && office && slate && job) placeOrHold(db, office, cairn, hs, { rooferId: "cairn", jobId: job.id, channel: "app", jobRef: `${job.ref} ${job.title}`, siteAddress: job.address, fulfilment: "delivery", neededBy: ymd(now + 2 * DAY), window: "am", notes: "", lines: [{ sku: slate.sku, qty: 1500 }] }, new Date(now - 40 * 60_000).toISOString());
    const lead = db.products.find((p) => p.supplierId === SUPPLIER_ID && p.sku === "LD-C4-150");
    if (lead) db.movements.push({ id: nid("m"), at: new Date(now - 26 * 3_600_000).toISOString(), supplierId: SUPPLIER_ID, sku: lead.sku, qty: -Math.max(2, Math.ceil(120 / lead.price)), kind: "adjust", ref: undefined, by: uid(SUPPLIER_ID, "yard"), note: "Damaged in the yard" } as (typeof db.movements)[number]);
  }
  return db;
}
