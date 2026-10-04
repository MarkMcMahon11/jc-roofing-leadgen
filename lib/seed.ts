// Demo data: Healeys Roofing Supplies (Dumfries), JC Roofing and two made-up roofing firms, a realistic Scottish roofing
// catalogue, 60 days of order history and a handful of live orders in every state.
// Prices, levels and lead times are placeholders until Healeys gives real figures.
import type { Db, Movement, Order, OrderLine, Org, Product, User } from "./types";
import { autoDraft } from "./engine";

export const SUPPLIER_ID = "healeys";

const orgs: Org[] = [
  { id: "rooflink", kind: "platform", name: "RoofLink D&G", short: "RoofLink", town: "Dumfries", phone: "", color: "#17202b" },
  { id: SUPPLIER_ID, kind: "supplier", name: "Healeys Roofing Supplies", short: "Healeys", town: "Dumfries", phone: "", color: "#0f5c4d" },
  { id: "jc", kind: "roofer", name: "JC Roofing", short: "JC Roofing", town: "Dumfries", phone: "", color: "#b11017" },
  { id: "solway", kind: "roofer", name: "Solway Roofing (demo)", short: "Solway", town: "Annan", phone: "", color: "#1d4ed8" },
  { id: "nith", kind: "roofer", name: "Nithsdale Slaters (demo)", short: "Nithsdale", town: "Thornhill", phone: "", color: "#7c3aed" },
];

const users: User[] = [
  { id: "mark", orgId: "rooflink", name: "Mark (system owner)", role: "platform" },
  { id: "h-manager", orgId: SUPPLIER_ID, name: "Yard manager", role: "manager" },
  { id: "h-counter", orgId: SUPPLIER_ID, name: "Counter staff", role: "counter" },
  { id: "h-yard", orgId: SUPPLIER_ID, name: "Yard picker", role: "yard" },
  { id: "h-driver", orgId: SUPPLIER_ID, name: "Delivery driver", role: "driver" },
  { id: "jc-owner", orgId: "jc", name: "JC owner", role: "owner" },
  { id: "jc-office", orgId: "jc", name: "JC office", role: "office" },
  { id: "jc-crew", orgId: "jc", name: "JC squad leader", role: "crew" },
  { id: "solway-owner", orgId: "solway", name: "Solway owner", role: "owner" },
  { id: "solway-crew", orgId: "solway", name: "Solway squad leader", role: "crew" },
  { id: "nith-owner", orgId: "nith", name: "Nithsdale owner", role: "owner" },
  { id: "nith-crew", orgId: "nith", name: "Nithsdale squad leader", role: "crew" },
];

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

const STREETS = ["Annan Road, Dumfries", "Lockerbie Road, Dumfries", "High Street, Moffat", "Church Street, Castle Douglas", "Kirkpatrick Fleming", "Moffat Road, Lockerbie", "Drumlanrig Street, Thornhill", "King Street, Castle Douglas", "Queensberry Street, Annan", "St Michael Street, Dumfries", "Mill Road, Dalbeattie", "Main Street, Gretna"];
const ROOFERS = ["jc", "solway", "nith"];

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

const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);
const DAY = 86_400_000;

export function seedDb(now: number): Db {
  const r = rng(20261005);
  const products: Product[] = SPECS.map(([sku, name, category, unit, price, location, minLevel, leadDays, restockPack, vendor]) => ({
    sku, supplierId: SUPPLIER_ID, name, category, unit, price, location, minLevel, leadDays, restockPack, vendor, active: true,
  }));
  const movements: Movement[] = [];
  const orders: Order[] = [];
  let orderNo = 1000;
  let idNo = 1;
  const nid = (p: string) => `${p}${(idNo++).toString(36)}`;
  const crewOf = (org: string) => users.find((u) => u.orgId === org && u.role === "crew")!.id;
  const dispatched = new Map<string, number>();

  // ---- 60 days of completed orders ----
  for (let d = 60; d >= 1; d--) {
    const day = now - d * DAY;
    const wd = new Date(day).getUTCDay();
    if (wd === 0) continue; // Sundays closed
    const n = wd === 6 ? 1 : 2 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const roofer = ROOFERS[Math.floor(r() * ROOFERS.length)];
      // Later weeks lean towards the slate kits so the demo shows rising slate demand.
      const kit = KITS[d < 18 && r() < 0.35 ? 0 : Math.floor(r() * KITS.length)];
      const scale = 0.6 + r() * 0.9;
      const lines: OrderLine[] = kit.map(([sku, q]) => {
        const p = products.find((x) => x.sku === sku)!;
        const qty = Math.max(1, Math.round((q * scale) / (q >= 100 ? 50 : 1)) * (q >= 100 ? 50 : 1));
        return { sku: p.sku, qty, picked: qty, pickedBy: "h-yard", received: qty };
      });
      const at = new Date(day + (7 + r() * 8) * 3_600_000).toISOString();
      const deliveredAt = new Date(Date.parse(at) + (2 + r() * 20) * 3_600_000).toISOString();
      const collect = r() < 0.25;
      const id = `HR-${++orderNo}`;
      orders.push({
        id, supplierId: SUPPLIER_ID, rooferId: roofer, placedBy: crewOf(roofer), channel: r() < 0.7 ? "app" : "phone",
        jobRef: `${roofer.toUpperCase()}-${200 + Math.floor(r() * 300)}`, siteAddress: `${1 + Math.floor(r() * 90)} ${STREETS[Math.floor(r() * STREETS.length)]}`,
        fulfilment: collect ? "collect" : "delivery", neededBy: ymd(Date.parse(deliveredAt)), window: "any", notes: "",
        status: collect ? "collected" : "delivered", lines,
        events: [
          { at, by: crewOf(roofer), kind: "submitted", text: "Order placed" },
          { at: deliveredAt, by: collect ? "h-counter" : "h-driver", kind: collect ? "collected" : "delivered", text: collect ? "Collected from the yard" : "Delivered to site" },
        ],
        createdAt: at, updatedAt: deliveredAt, podName: collect ? undefined : "Site foreman",
        receipt: { at: deliveredAt, by: crewOf(roofer), allGood: true },
      });
      for (const l of lines) {
        movements.push({ id: nid("m"), at: deliveredAt, supplierId: SUPPLIER_ID, sku: l.sku, qty: -l.qty, kind: "dispatch", ref: id, by: "h-yard" });
        dispatched.set(l.sku, (dispatched.get(l.sku) ?? 0) + l.qty);
      }
    }
  }

  // ---- opening stock 61 days ago = target end level + everything that went out (minus mid-period restocks) ----
  const open = now - 61 * DAY;
  // End stock is set relative to real demand: most items healthy, a few deliberately low/out so the reorder screen has work.
  const HEALTH: Record<string, number> = { "MB-PERMO": 0.5, "LD-C5-450": 0.6, "SF-UPVC-300": 0.7, "GR-MAT450": 0.8 };
  for (const s of SPECS) {
    const [sku, , , , , , minLevel, leadDays, pack] = s;
    const out = dispatched.get(sku) ?? 0;
    const perDay = out / 60;
    const point = Math.max(minLevel, Math.ceil(perDay * (leadDays + 7)));
    const end = sku === "SL-WE-5025" ? 260 : Math.round(point * (HEALTH[sku] ?? 2.2 + ((sku.length * 7) % 10) / 10)); // 260 Welsh = the short pick in the live demo order
    // Pretend one restock arrived 30 days ago, never more than keeps the running balance ≥ 0 before it landed.
    const outAfter = movements.filter((m) => m.sku === sku && m.kind === "dispatch" && Date.parse(m.at) >= now - 30 * DAY).reduce((t, m) => t - m.qty, 0);
    const restock = out > end * 2 ? Math.min(Math.round(out / 2 / pack) * pack, Math.floor((end + outAfter) / pack) * pack) : 0;
    movements.unshift({ id: nid("m"), at: new Date(open).toISOString(), supplierId: SUPPLIER_ID, sku, qty: end + out - restock, kind: "opening", by: "h-manager", note: "Opening stock count" });
    if (restock) movements.push({ id: nid("m"), at: new Date(now - 30 * DAY).toISOString(), supplierId: SUPPLIER_ID, sku, qty: restock, kind: "receive", ref: "PO-1990", by: "h-yard", note: "Delivery from manufacturer" });
  }

  // ---- live orders, one or more in every state ----
  const live = (o: Partial<Order> & { rooferId: string; lines: OrderLine[]; status: Order["status"]; hoursAgo: number }) => {
    const created = new Date(now - o.hoursAgo * 3_600_000).toISOString();
    const id = `HR-${++orderNo}`;
    const { hoursAgo: _h, ...rest } = o;
    void _h;
    const order: Order = {
      id, supplierId: SUPPLIER_ID, placedBy: crewOf(o.rooferId), channel: "app", jobRef: "", siteAddress: "", fulfilment: "delivery",
      neededBy: ymd(now + DAY), window: "am", notes: "", events: [{ at: created, by: o.placedBy ?? crewOf(o.rooferId), kind: "submitted", text: "Order placed" }],
      createdAt: created, updatedAt: created, ...rest,
    };
    orders.push(order);
    return order;
  };
  live({ rooferId: "jc", status: "submitted", hoursAgo: 0.2, jobRef: "JC-512 Re-slate", siteAddress: "14 Annan Road, Dumfries", neededBy: ymd(now + DAY), window: "am",
    notes: "Crane off-load please, narrow lane", lines: [{ sku: "SL-SP-5025", qty: 1500 }, { sku: "BT-2550-48", qty: 70 }, { sku: "NL-CU-38", qty: 8 }, { sku: "MB-PERMO", qty: 3 }, { sku: "RD-HR-GY", qty: 14 }] });
  live({ rooferId: "nith", status: "submitted", hoursAgo: 1.4, channel: "phone", placedBy: "h-counter", jobRef: "Farmhouse porch", siteAddress: "Drumlanrig Street, Thornhill", neededBy: ymd(now), window: "pm",
    notes: "Phoned in by owner", lines: [{ sku: "LD-C4-150", qty: 2 }, { sku: "LD-SEAL", qty: 3 }, { sku: "SL-RECL", qty: 80 }] });
  const acc = live({ rooferId: "solway", status: "accepted", hoursAgo: 3, jobRef: "SR-88 Gutters", siteAddress: "22 Queensberry Street, Annan", neededBy: ymd(now + DAY), window: "any",
    lines: [{ sku: "GT-HR-112", qty: 12 }, { sku: "GT-UNION", qty: 12 }, { sku: "DP-68-25", qty: 4 }, { sku: "FS-UPVC-225", qty: 8 }, { sku: "SF-UPVC-300", qty: 8 }] });
  acc.events.push({ at: new Date(now - 2.5 * 3_600_000).toISOString(), by: "h-counter", kind: "accepted", text: "Order accepted" });
  const pick = live({ rooferId: "jc", status: "picking", hoursAgo: 20, jobRef: "JC-509 Flat roof", siteAddress: "3 Mill Road, Dalbeattie", neededBy: ymd(now), window: "pm",
    lines: [{ sku: "GR-RESIN", qty: 3, picked: 3, pickedBy: "h-yard" }, { sku: "GR-TOPCT", qty: 2 }, { sku: "GR-MAT450", qty: 1 }, { sku: "GR-TRIM", qty: 10 }, { sku: "OSB3-18", qty: 10, picked: 10, pickedBy: "h-yard" }] });
  pick.events.push({ at: new Date(now - 19 * 3_600_000).toISOString(), by: "h-counter", kind: "accepted", text: "Order accepted" }, { at: new Date(now - 2 * 3_600_000).toISOString(), by: "h-yard", kind: "picking", text: "Picking started" });
  const sub = live({ rooferId: "nith", status: "picking", hoursAgo: 26, jobRef: "Church roof repair", siteAddress: "St Michael Street, Dumfries", neededBy: ymd(now + 2 * DAY), window: "am",
    lines: [{ sku: "SL-WE-5025", qty: 300, picked: 260, pickedBy: "h-yard", sub: { sku: "SL-SP-5025", qty: 40, status: "proposed", note: "Only 260 Welsh in the yard — 40 Spanish heavy to finish the back slope?" } }, { sku: "HK-SS-100", qty: 1, picked: 1, pickedBy: "h-yard" }] });
  sub.events.push({ at: new Date(now - 4 * 3_600_000).toISOString(), by: "h-yard", kind: "sub", text: "Substitute proposed for Welsh slate 500×250 — waiting for roofer" });
  const rdy = live({ rooferId: "solway", status: "ready", hoursAgo: 22, fulfilment: "collect", jobRef: "SR-91 Chimney", siteAddress: "Collect from yard", neededBy: ymd(now), window: "am",
    lines: [{ sku: "LD-C4-300", qty: 1, picked: 1 }, { sku: "CM-25", qty: 4, picked: 4 }, { sku: "SD-BULK", qty: 1, picked: 1 }] });
  rdy.events.push({ at: new Date(now - 3 * 3_600_000).toISOString(), by: "h-yard", kind: "ready", text: "Ready for collection — Bay K" });
  const out = live({ rooferId: "jc", status: "dispatched", hoursAgo: 28, jobRef: "JC-506 Tile roof", siteAddress: "41 Moffat Road, Lockerbie", neededBy: ymd(now), window: "am", van: "Van 1",
    lines: [{ sku: "TL-MOD-SG", qty: 500, picked: 500 }, { sku: "BT-2538-48", qty: 40, picked: 40 }, { sku: "VG-DRY-UNI", qty: 14, picked: 14 }, { sku: "RD-DRY-6M", qty: 1, picked: 1 }] });
  out.events.push({ at: new Date(now - 1.5 * 3_600_000).toISOString(), by: "h-driver", kind: "dispatched", text: "Out for delivery on Van 1" });
  for (const l of out.lines) movements.push({ id: nid("m"), at: new Date(now - 1.5 * 3_600_000).toISOString(), supplierId: SUPPLIER_ID, sku: l.sku, qty: -l.qty, kind: "dispatch", ref: out.id, by: "h-driver" });
  // A delivered order the roofer still has to check in, and one with a reported problem.
  const last = orders.filter((o) => o.status === "delivered" && o.rooferId === "jc").at(-1);
  if (last) { last.receipt = undefined; last.updatedAt = new Date(now - 5 * 3_600_000).toISOString(); }
  const bad = orders.filter((o) => o.status === "delivered" && o.rooferId === "solway").at(-1);
  if (bad) {
    bad.issue = { open: true, text: "2 ridge tiles cracked on arrival", at: new Date(now - 26 * 3_600_000).toISOString() };
    bad.receipt = { at: bad.issue.at, by: crewOf("solway"), allGood: false, note: bad.issue.text };
  }

  const db: Db = {
    version: 1, rev: 0, seededAt: new Date(now).toISOString(), orgs: structuredClone(orgs), users: structuredClone(users), products, movements, orders,
    purchaseOrders: [
      { id: "PO-2001", supplierId: SUPPLIER_ID, vendor: "Klöber", lines: [{ sku: "MB-PERMO", qty: 8 }], status: "sent", createdAt: new Date(now - 3 * DAY).toISOString(), expectedAt: ymd(now + 4 * DAY), by: "h-manager" },
    ],
    notifications: [],
    counters: { order: orderNo, po: 2001, id: idNo },
  };
  autoDraft(db, SUPPLIER_ID, now);
  return db;
}
