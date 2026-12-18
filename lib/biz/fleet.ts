// Vans, servicing, fines, driving licences and running costs — brought over from the original roofer app and joined up with
// the network: the usual driver is a crew member, deadlines feed the "Waiting on you" list and notifications, and
// running costs feed Profit. Pure (no server calls), so it is easy to test.
import type { Db, Expense, ExpenseCategory, Fine, FineStatus, ServiceType, Vehicle, VehicleStatus, Worker } from "../types";
import { ymd } from "../format";
import { expiry, expiryText, type Expiry } from "./safety";

export const VEHICLE_STATUS: Record<VehicleStatus, { label: string; tone: "green" | "amber" | "red" | "gray" }> = {
  in_use: { label: "On the road", tone: "green" },
  at_yard: { label: "At the yard", tone: "amber" },
  in_garage: { label: "In the garage", tone: "red" },
  off_road: { label: "Off the road (SORN)", tone: "gray" },
};
export const SERVICE_TYPE: Record<ServiceType, string> = { service: "Service", mot: "MOT", repair: "Repair", tyres: "Tyres", bodywork: "Bodywork", equipment: "Racking / equipment" };
export const FINE_TYPE: Record<Fine["type"], string> = { parking: "Parking", speeding: "Speeding", bus_lane: "Bus lane", congestion: "Low emission / congestion", other: "Other" };
export const FINE_STATUS: Record<FineStatus, { label: string; tone: "red" | "blue" | "gray" | "violet" | "amber" }> = {
  to_name: { label: "Name the driver", tone: "red" },
  named: { label: "Driver named", tone: "blue" },
  paid: { label: "Paid by the company", tone: "gray" },
  recharged: { label: "Paid back by the driver", tone: "violet" },
  appealed: { label: "Appealing", tone: "amber" },
};
export const EXPENSE_CAT: Record<ExpenseCategory, string> = {
  fuel: "Fuel", repairs: "Repairs and servicing", insurance: "Insurance", road_tax: "Vehicle tax", mot: "MOT", tyres: "Tyres",
  parking: "Parking and tolls", equipment: "Tools and equipment", fines: "Fines", phones: "Phones and software", premises: "Yard and office", other: "Other",
};
export const DOC_LABEL = { mot: "MOT", tax: "Vehicle tax", insurance: "Insurance", breakdown: "Breakdown cover" } as const;

const DAY = 86_400_000;
export const plusDays = (day: string, n: number) => ymd(Date.parse(`${day}T12:00:00Z`) + n * DAY);
export const plusMonths = (day: string, n: number) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
const DOC_WARN = 30; // days' notice for MOT / tax / insurance
const SERVICE_MILES_WARN = 1000;
export const LICENCE_CHECK_DAYS = 183; // check each driver's licence with the DVLA every six months

export type Deadline = { what: string; date?: string; e: Expiry; miles?: number };
/** Everything with a date on one van, soonest first. Off-road (SORN) vans only need their MOT watching. */
export function vanDeadlines(v: Vehicle, now: number): Deadline[] {
  const out: Deadline[] = [];
  const docs = v.status === "off_road" ? (["mot"] as const) : (["mot", "tax", "insurance", "breakdown"] as const);
  for (const k of docs) { const d = v.docs[k]; if (d) out.push({ what: DOC_LABEL[k], date: d, e: expiry(d, now, DOC_WARN) }); }
  if (v.nextServiceDate) out.push({ what: "Service", date: v.nextServiceDate, e: expiry(v.nextServiceDate, now, 14) });
  if (v.nextServiceMiles) {
    const miles = v.nextServiceMiles - v.mileage;
    out.push({ what: "Service", miles, e: { days: miles, state: miles < 0 ? "expired" : miles <= SERVICE_MILES_WARN ? "soon" : "ok" } });
  }
  return out.sort((a, b) => (a.e.state === b.e.state ? 0 : a.e.state === "expired" ? -1 : b.e.state === "expired" ? 1 : a.e.state === "soon" ? -1 : 1) || (a.date ?? "9").localeCompare(b.date ?? "9"));
}
export const deadlineText = (d: Deadline) => d.miles !== undefined
  ? (d.miles < 0 ? `service overdue by ${(-d.miles).toLocaleString("en-GB")} miles` : `service due in ${d.miles.toLocaleString("en-GB")} miles`)
  : d.what === "Service"
    ? (d.e.days < 0 ? `service overdue by ${-d.e.days} day${d.e.days === -1 ? "" : "s"}` : d.e.days === 0 ? "service due today" : `service due in ${d.e.days} day${d.e.days === 1 ? "" : "s"}`)
    : `${d.what} ${expiryText(d.e)}`;

export type LicenceState = { expired: boolean; soon: boolean; points: number; checkDue: boolean; e?: Expiry };
export function licenceState(w: Worker, now: number): LicenceState | null {
  if (!w.drives) return null;
  const e = w.licence?.expires ? expiry(w.licence.expires, now, 60) : undefined;
  const checked = w.licence?.checkedAt ? Date.parse(`${w.licence.checkedAt}T12:00:00Z`) : 0;
  return { e, expired: e?.state === "expired", soon: e?.state === "soon", points: w.licence?.points ?? 0, checkDue: !checked || now - checked > LICENCE_CHECK_DAYS * DAY };
}

export type FleetAlert = { text: string; href: string; level: "info" | "action" | "warning" };
/** What needs doing on the vans, fines and drivers' licences — for "Waiting on you" and notifications (owner and office). */
export function fleetAlerts(db: Db, rooferId: string, now: number): FleetAlert[] {
  const out: FleetAlert[] = [];
  const today = ymd(now);
  const workers = new Map(db.workers.filter((w) => w.rooferId === rooferId).map((w) => [w.id, w]));
  for (const v of db.vehicles.filter((x) => x.rooferId === rooferId)) {
    for (const d of vanDeadlines(v, now)) {
      if (d.e.state === "ok") continue;
      const legal = d.what === "MOT" || d.what === "Vehicle tax" || d.what === "Insurance";
      out.push({ text: `${v.reg}: ${deadlineText(d)}${d.e.state === "expired" && legal && v.status !== "off_road" ? " — it mustn't be driven" : ""}`, href: `/r/vans/${v.id}`, level: d.e.state === "expired" ? "warning" : "action" });
    }
    const driver = v.driverId ? workers.get(v.driverId) : undefined;
    if (driver && v.status === "in_use" && licenceState(driver, now)?.expired) out.push({ text: `${v.reg}: usual driver ${driver.name}'s licence has expired`, href: `/r/vans/${v.id}`, level: "warning" });
  }
  for (const f of db.fines.filter((x) => x.rooferId === rooferId)) {
    const v = db.vehicles.find((x) => x.id === f.vehicleId);
    const left = Math.round((Date.parse(`${f.nameBy}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / DAY);
    if (f.status === "to_name") out.push({ text: `Fine ${f.ref} (${v?.reg ?? "van"}): name the driver ${left < 0 ? `— the deadline passed ${-left} day${left === -1 ? "" : "s"} ago` : left === 0 ? "today" : `within ${left} day${left === 1 ? "" : "s"}`}`, href: "/r/fines", level: left <= 7 ? "warning" : "action" });
    if (f.discountBy && (f.status === "to_name" || f.status === "named") && f.discountBy >= today && f.discountBy <= plusDays(today, 3))
      out.push({ text: `Fine ${f.ref}: pay by ${new Date(`${f.discountBy}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })} to pay the reduced amount`, href: "/r/fines", level: "action" });
  }
  for (const w of workers.values()) {
    if (!w.active) continue;
    const l = licenceState(w, now);
    if (!l) continue;
    if (l.expired) out.push({ text: `${w.name}: driving licence expired — they mustn't drive the vans`, href: "/r/vans#drivers", level: "warning" });
    else if (l.soon && l.e) out.push({ text: `${w.name}: driving licence ${expiryText(l.e)}`, href: "/r/vans#drivers", level: "action" });
    if (l.points >= 9) out.push({ text: `${w.name} has ${l.points} points — 12 means a driving ban`, href: "/r/vans#drivers", level: "warning" });
    if (l.checkDue) out.push({ text: `Check ${w.name}'s driving licence with the DVLA (every 6 months)`, href: "/r/vans#drivers", level: "action" });
  }
  const rank = { warning: 0, action: 1, info: 2 } as const;
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

/** Running costs in a date range (YYYY-MM-DD, inclusive), by category. */
export function costsBetween(db: Db, rooferId: string, from: string, to: string) {
  const rows = db.expenses.filter((e) => e.rooferId === rooferId && e.date >= from && e.date <= to);
  const byCat = new Map<ExpenseCategory, number>();
  for (const e of rows) byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amount);
  return { rows: rows.sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at)), total: rows.reduce((s, e) => s + e.amount, 0), byCat: [...byCat].sort((a, b) => b[1] - a[1]) };
}
export const vanCosts = (db: Db, vehicleId: string, since: string) => db.expenses.filter((e) => e.vehicleId === vehicleId && e.date >= since).reduce((s, e) => s + e.amount, 0);

// ---- Demo only: Cairn Campbell's sample vans (made-up plates, prices and dates, relative to today) ----
export function seedFleet(db: Db, rooferId: string, now: number) {
  const T = ymd(now);
  const d = (n: number) => plusDays(T, n);
  const at = new Date(now).toISOString();
  const crew = db.workers.filter((w) => w.rooferId === rooferId && w.active && w.kind === "employee");
  const drv = (i: number) => crew[i % Math.max(1, crew.length)]?.id;
  crew.forEach((w, i) => { w.drives = i !== 4; if (w.drives) w.licence = { expires: d([420, 25, 800, 1200, 600, 900][i % 6]), points: [0, 3, 0, 6, 0, 9][i % 6], checkedAt: d(i === 2 ? -200 : -40) }; });
  const ins = d(160);
  const vans: Vehicle[] = [
    { id: "v_cc1", rooferId, reg: "SN70 XKR", make: "Ford", model: "Transit Custom", year: 2020, kind: "Van", fuel: "Diesel", status: "in_use", mileage: 61240, nextServiceMiles: 65000, nextServiceDate: d(40), docs: { mot: d(120), tax: d(200), insurance: ins, breakdown: d(75) }, driverId: drv(0), createdAt: at },
    { id: "v_cc2", rooferId, reg: "SH19 CMP", make: "Mercedes-Benz", model: "Sprinter pick-up", year: 2019, kind: "Pickup", fuel: "Diesel", status: "in_use", mileage: 88410, nextServiceMiles: 90000, nextServiceDate: d(15), docs: { mot: d(12), tax: d(100), insurance: ins, breakdown: d(75) }, driverId: drv(2), notes: "Hoist thorough examination (LOLER) due with the next service.", createdAt: at },
    { id: "v_cc3", rooferId, reg: "SK22 TRV", make: "Vauxhall", model: "Vivaro", year: 2022, kind: "Van", fuel: "Diesel", status: "in_use", mileage: 28900, nextServiceMiles: 30000, nextServiceDate: d(70), docs: { mot: d(400), tax: d(250), insurance: ins, breakdown: d(75) }, driverId: drv(1), createdAt: at },
    { id: "v_cc4", rooferId, reg: "SV68 LDG", make: "Vauxhall", model: "Vivaro", year: 2018, kind: "Van", fuel: "Diesel", status: "in_garage", mileage: 76300, nextServiceMiles: 75000, nextServiceDate: d(-20), docs: { mot: d(50), tax: d(20), insurance: ins, breakdown: d(75) }, driverId: drv(3), createdAt: at },
  ];
  db.vehicles.push(...vans);
  const ex = (id: string, date: string, category: ExpenseCategory, amount: number, description: string, vehicleId?: string, auto?: Expense["auto"]): Expense => ({ id, rooferId, date, category, amount, description, vehicleId, by: "Cairn Campbell", at, ...(auto ? { auto } : {}) });
  const svc = (id: string, vehicleId: string, type: ServiceType, description: string, garage: string, day: number, status: "booked" | "in" | "done", cost: number, mileage: number) => {
    db.vanServices.push({ id, rooferId, vehicleId, type, description, garage, date: d(day), status, cost, mileage, ...(status === "done" ? { doneAt: d(day), expenseId: `x_${id}` } : {}) });
    if (status === "done") db.expenses.push(ex(`x_${id}`, d(day), type === "mot" ? "mot" : type === "tyres" ? "tyres" : "repairs", cost, `${SERVICE_TYPE[type]}: ${description}`, vehicleId, "service"));
  };
  svc("vs_cc1", "v_cc1", "service", "Full service and oil change", "Dumfries Van Centre", -62, "done", 285, 56200);
  svc("vs_cc2", "v_cc3", "tyres", "Two new rear tyres", "Kwik Tyres Dumfries", -45, "done", 420, 24500);
  svc("vs_cc3", "v_cc2", "bodywork", "Tailgate and side rail repair", "Galloway Truck & Van", -31, "done", 220, 85900);
  svc("vs_cc4", "v_cc4", "repair", "Front brake discs and pads", "Galloway Truck & Van", -3, "in", 540, 76300);
  svc("vs_cc5", "v_cc2", "mot", "MOT test", "Dumfries Van Centre", 9, "booked", 55, 88900);
  svc("vs_cc6", "v_cc1", "service", "Service (65,000 miles)", "Dumfries Van Centre", 30, "booked", 295, 64500);
  const fine = (id: string, vehicleId: string, workerId: string | undefined, day: number, ref: string, type: Fine["type"], description: string, location: string, points: number, amount: number, status: FineStatus, reduced = true): Fine =>
    ({ id, rooferId, vehicleId, ...(workerId ? { workerId } : {}), date: d(day), ref, type, description, location, points, amount, nameBy: d(day + 28), ...(reduced ? { discountBy: d(day + 14) } : {}), status, ...(status === "named" && points ? { pointsAdded: true } : {}) });
  db.fines.push(
    fine("f_cc1", "v_cc2", drv(2), -12, "DG24881920", "parking", "Parked on double yellow lines", "Church Crescent, Dumfries", 0, 70, "to_name"),
    fine("f_cc2", "v_cc1", drv(0), -20, "SP-554021", "speeding", "40 mph in a 30 limit (fixed penalty)", "A75 near Annan", 3, 100, "named", false),
    fine("f_cc3", "v_cc3", undefined, -24, "GCC-30993317", "bus_lane", "Drove in a bus lane during its hours", "Hope Street, Glasgow", 0, 60, "to_name"),
    fine("f_cc4", "v_cc3", undefined, -70, "DG24773305", "parking", "Parking beyond paid time", "Buccleuch Street, Dumfries", 0, 50, "paid"),
  );
  db.expenses.push(ex("x_f_cc4", d(-60), "fines", 50, "Fine DG24773305 (SK22 TRV)", "v_cc3", "fine"));
  db.fines.find((f) => f.id === "f_cc4")!.expenseId = "x_f_cc4";
  // A few months of the everyday running costs
  for (let m = 0; m < 3; m++) {
    const base = -m * 30;
    db.expenses.push(
      ex(`x_fuel1_${m}`, d(base - 2), "fuel", 412 + m * 17, "Fuel card statement (4 vans)", undefined),
      ex(`x_ins_${m}`, d(base - 5), "insurance", 310, "Fleet insurance (monthly)", undefined),
      ex(`x_phone_${m}`, d(base - 8), "phones", 96, "Crew mobiles and tracker subscription", undefined),
      ex(`x_park_${m}`, d(base - 11), "parking", 24 + m * 6, "Parking and tolls", undefined),
    );
  }
}
