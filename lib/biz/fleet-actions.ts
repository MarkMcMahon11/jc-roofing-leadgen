"use server";
// Vans, servicing, fines, drivers' licences and running costs. Owner and office run the vans; money (running costs,
// fine amounts) is the owner's. A finished service or a paid fine writes its own running-cost line, so Profit stays right.
import { z } from "zod";
import { act, fail, no, nextId, notify, type Result } from "../act";
import { canManage } from "./common";
import { ymd } from "../format";
import { plusMonths, SERVICE_TYPE, EXPENSE_CAT } from "./fleet";
import type { Db, Expense, ExpenseCategory, Org, User, Vehicle } from "../types";

const Id = z.string().min(1).max(60);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const OptDay = Day.optional().or(z.literal(""));
const Text = (max: number) => z.string().trim().max(max);
const Money = z.number({ message: "Amount" }).min(0, "Amount").max(1_000_000);
const Miles = z.number({ message: "Mileage" }).int("Whole miles").min(0).max(2_000_000);

const roofer = (org: Org) => { if (org.kind !== "roofer") no("Not allowed."); };
const mustManage = (user: User, org: Org) => { roofer(org); if (!canManage(user.role)) no("Only the owner or office can change the vans."); };
const mustOwn = (user: User, org: Org) => { roofer(org); if (user.role !== "owner") no("Only the owner can see and change running costs."); };
const vanOf = (db: Db, org: Org, id: string) => db.vehicles.find((v) => v.id === id && v.rooferId === org.id) ?? no("Van not found.");
const driverOk = (db: Db, org: Org, id?: string) => { if (id && !db.workers.some((w) => w.id === id && w.rooferId === org.id)) no("That driver isn't on your team."); };
const cleanReg = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^([A-Z]{2}\d{2})([A-Z]{3})$/, "$1 $2");

function addExpense(db: Db, org: Org, by: string, now: string, e: Omit<Expense, "id" | "rooferId" | "by" | "at">) {
  const x: Expense = { id: nextId(db, "x"), rooferId: org.id, by, at: now, ...e };
  db.expenses.push(x);
  return x;
}

// ---- Vans ----
const VanIn = z.object({
  id: Id.optional(),
  reg: Text(12).min(2, "Registration"),
  make: Text(40).min(1, "Make"), model: Text(60).min(1, "Model"),
  year: z.number().int().min(1980).max(2100).optional(),
  kind: z.enum(["Van", "Pickup", "Tipper", "Flatbed", "Car"]), fuel: z.enum(["Diesel", "Petrol", "Electric", "Hybrid"]),
  mileage: Miles, nextServiceMiles: Miles.optional(), nextServiceDate: OptDay,
  mot: Day, tax: Day, insurance: Day, breakdown: OptDay,
  driverId: Id.optional().or(z.literal("")), notes: Text(500).optional(),
});
export async function saveVan(input: z.input<typeof VanIn>): Promise<Result> {
  const p = VanIn.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the van details.");
  const v = p.data;
  return act((db, { user, org }, now) => {
    mustManage(user, org);
    const reg = cleanReg(v.reg);
    if (reg.replace(" ", "").length < 2) no("Check the registration.");
    if (db.vehicles.some((x) => x.rooferId === org.id && x.id !== v.id && x.reg.replace(" ", "") === reg.replace(" ", ""))) no(`${reg} is already on your vans.`);
    driverOk(db, org, v.driverId || undefined);
    const fields = {
      reg, make: v.make, model: v.model, year: v.year, kind: v.kind, fuel: v.fuel,
      nextServiceMiles: v.nextServiceMiles, nextServiceDate: v.nextServiceDate || undefined,
      docs: { mot: v.mot, tax: v.tax, insurance: v.insurance, breakdown: v.breakdown || undefined },
      driverId: v.driverId || undefined, notes: v.notes || undefined,
    } satisfies Partial<Vehicle>;
    if (v.id) {
      const van = vanOf(db, org, v.id);
      if (v.mileage < van.mileage) no(`The mileage can't go down (it was ${van.mileage.toLocaleString("en-GB")}).`);
      if (v.mileage !== van.mileage) { van.mileage = v.mileage; van.mileageAt = ymd(Date.parse(now)); }
      Object.assign(van, fields);
      return van.id;
    }
    const id = nextId(db, "v");
    db.vehicles.push({ id, rooferId: org.id, status: "in_use", mileage: v.mileage, mileageAt: ymd(Date.parse(now)), createdAt: now, ...fields });
    return id;
  });
}

export async function setVanStatus(id: string, status: Vehicle["status"]): Promise<Result> {
  if (!Id.safeParse(id).success || !["in_use", "at_yard", "in_garage", "off_road"].includes(status)) return fail("Invalid request.");
  return act((db, { user, org }) => { mustManage(user, org); vanOf(db, org, id).status = status; });
}

/** Anyone at the company can put in today's mileage (the driver usually does it from their phone). */
export async function updateMileage(id: string, mileage: number): Promise<Result> {
  if (!Id.safeParse(id).success || !Miles.safeParse(mileage).success) return fail("Enter the mileage in whole miles.");
  return act((db, { org }, now) => {
    roofer(org);
    const van = vanOf(db, org, id);
    if (mileage < van.mileage) no(`That's less than the last reading (${van.mileage.toLocaleString("en-GB")}).`);
    if (mileage - van.mileage > 50_000) no("That's over 50,000 miles more than the last reading — check the number.");
    van.mileage = mileage;
    van.mileageAt = ymd(Date.parse(now));
  });
}

export async function removeVan(id: string): Promise<Result> {
  if (!Id.safeParse(id).success) return fail("Invalid request.");
  return act((db, { user, org }) => {
    mustOwn(user, org);
    vanOf(db, org, id);
    if (db.fines.some((f) => f.vehicleId === id && (f.status === "to_name" || f.status === "named" || f.status === "appealed"))) no("This van has a fine still open. Sort the fine out first.");
    // Keep the money history (running costs stay in Profit); drop the van's own records.
    db.vehicles = db.vehicles.filter((v) => v.id !== id);
    db.vanServices = db.vanServices.filter((s) => s.vehicleId !== id);
    for (const e of db.expenses) if (e.vehicleId === id) e.vehicleId = undefined;
  });
}

// ---- Garage visits: services, MOTs, repairs ----
const ServiceIn = z.object({
  vehicleId: Id, type: z.enum(["service", "mot", "repair", "tyres", "bodywork", "equipment"]),
  description: Text(200).min(2, "What's being done"), garage: Text(80).min(2, "Garage"),
  date: Day, cost: Money, mileage: Miles.optional(),
});
export async function addService(input: z.input<typeof ServiceIn>): Promise<Result> {
  const p = ServiceIn.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the booking.");
  const v = p.data;
  return act((db, { user, org }) => {
    mustManage(user, org);
    const van = vanOf(db, org, v.vehicleId);
    const id = nextId(db, "vs");
    db.vanServices.push({ id, rooferId: org.id, vehicleId: van.id, type: v.type, description: v.description, garage: v.garage, date: v.date, status: "booked", cost: v.cost, mileage: v.mileage });
    return id;
  });
}

/** Booked → in the garage → done. Done writes the cost to running costs and moves the van's next due dates on. */
export async function setServiceStatus(id: string, status: "in" | "done" | "cancel", cost?: number): Promise<Result> {
  if (!Id.safeParse(id).success || !["in", "done", "cancel"].includes(status) || (cost !== undefined && !Money.safeParse(cost).success)) return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    mustManage(user, org);
    const s = db.vanServices.find((x) => x.id === id && x.rooferId === org.id) ?? no("Booking not found.");
    const van = vanOf(db, org, s.vehicleId);
    if (s.status === "done") no("That's already done.");
    if (status === "cancel") { db.vanServices = db.vanServices.filter((x) => x.id !== id); if (van.status === "in_garage" && s.status === "in") van.status = "in_use"; return; }
    if (status === "in") { s.status = "in"; van.status = "in_garage"; return; }
    const today = ymd(Date.parse(now));
    if (cost !== undefined) s.cost = cost;
    s.status = "done"; s.doneAt = today;
    if (s.mileage && s.mileage > van.mileage) { van.mileage = s.mileage; van.mileageAt = today; }
    if (s.type === "service") { van.nextServiceMiles = (s.mileage ?? van.mileage) + 10_000; van.nextServiceDate = plusMonths(today, 12); }
    if (s.type === "mot") van.docs.mot = plusMonths(van.docs.mot > today ? van.docs.mot : today, 12);
    if (van.status === "in_garage") van.status = "in_use";
    if (s.cost > 0) {
      const cat: ExpenseCategory = s.type === "mot" ? "mot" : s.type === "tyres" ? "tyres" : s.type === "equipment" ? "equipment" : "repairs";
      s.expenseId = addExpense(db, org, user.name, now, { date: today, category: cat, amount: s.cost, description: `${SERVICE_TYPE[s.type]}: ${s.description} (${van.reg})`, vehicleId: van.id, auto: "service" }).id;
    }
    notify(db, org.id, `${van.reg} is back from ${s.garage}${s.type === "mot" ? " — MOT passed" : ""}`, `/r/vans/${van.id}`, "info", ["owner", "office"]);
  });
}

// ---- Fines ----
const FineIn = z.object({
  vehicleId: Id, date: Day, ref: Text(40).min(3, "Fine reference"),
  type: z.enum(["parking", "speeding", "bus_lane", "congestion", "other"]),
  description: Text(200).min(2, "What it was for"), location: Text(120),
  points: z.number().int().min(0).max(12), amount: Money,
  nameBy: Day, discountBy: OptDay, workerId: Id.optional().or(z.literal("")),
});
export async function addFine(input: z.input<typeof FineIn>): Promise<Result> {
  const p = FineIn.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the fine.");
  const v = p.data;
  return act((db, { user, org }) => {
    mustManage(user, org);
    const van = vanOf(db, org, v.vehicleId);
    if (db.fines.some((f) => f.rooferId === org.id && f.ref.toLowerCase() === v.ref.toLowerCase())) no("That fine is already in.");
    // Who had the van? The usual driver is a good first guess — the owner or office confirms it when naming them.
    const id = nextId(db, "f");
    db.fines.push({ id, rooferId: org.id, vehicleId: van.id, workerId: v.workerId || van.driverId, date: v.date, ref: v.ref, type: v.type, description: v.description, location: v.location, points: v.points, amount: v.amount, nameBy: v.nameBy, discountBy: v.discountBy || undefined, status: "to_name" });
    return id;
  });
}

/** Tell the council / police who was driving. Any penalty points go onto that driver's licence record. */
export async function nameDriver(id: string, workerId: string): Promise<Result> {
  if (!Id.safeParse(id).success || !Id.safeParse(workerId).success) return fail("Pick the driver.");
  return act((db, { user, org }) => {
    mustManage(user, org);
    const f = db.fines.find((x) => x.id === id && x.rooferId === org.id) ?? no("Fine not found.");
    if (f.status !== "to_name") no("The driver's already been named.");
    const w = db.workers.find((x) => x.id === workerId && x.rooferId === org.id) ?? no("That driver isn't on your team.");
    f.workerId = w.id; f.status = "named";
    if (f.points > 0 && !f.pointsAdded) {
      w.licence = { ...w.licence, points: (w.licence?.points ?? 0) + f.points };
      f.pointsAdded = true;
      if ((w.licence.points ?? 0) >= 9) notify(db, org.id, `${w.name} is now on ${w.licence.points} points — 12 means a driving ban`, "/r/team", "warning", ["owner", "office"]);
    }
  });
}

/** Company pays it (→ running costs), the driver pays it back (→ the cost is cancelled out), or it's being appealed. */
export async function setFineStatus(id: string, status: "paid" | "recharged" | "appealed" | "cancelled"): Promise<Result> {
  if (!Id.safeParse(id).success || !["paid", "recharged", "appealed", "cancelled"].includes(status)) return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    mustManage(user, org);
    const f = db.fines.find((x) => x.id === id && x.rooferId === org.id) ?? no("Fine not found.");
    const van = db.vehicles.find((v) => v.id === f.vehicleId);
    const today = ymd(Date.parse(now));
    if (status === "cancelled") {
      // Appeal won (or it was sent in error): no cost, and take back any points it added.
      if (f.status === "paid" || f.status === "recharged") no("This fine has been paid — it can't be cancelled now.");
      if (f.pointsAdded) { const w = db.workers.find((x) => x.id === f.workerId); if (w?.licence) w.licence.points = Math.max(0, (w.licence.points ?? 0) - f.points); }
      db.fines = db.fines.filter((x) => x.id !== id);
      return;
    }
    if (status === "appealed") { if (f.status === "paid" || f.status === "recharged") no("It's already been paid."); f.status = "appealed"; return; }
    if (status === "paid") {
      if (f.status === "paid" || f.status === "recharged") no("It's already been paid.");
      if (user.role !== "owner") no("Only the owner can record paying a fine (it's money out).");
      f.status = "paid";
      f.expenseId = addExpense(db, org, user.name, now, { date: today, category: "fines", amount: f.amount, description: `Fine ${f.ref}${van ? ` (${van.reg})` : ""}`, vehicleId: f.vehicleId, auto: "fine" }).id;
      return;
    }
    // recharged: the driver paid the company back, so the cost comes off running costs
    if (user.role !== "owner") no("Only the owner can record a driver paying back a fine.");
    if (f.status !== "paid") no("Record the company paying it first.");
    f.status = "recharged";
    if (f.expenseId) db.expenses = db.expenses.filter((e) => e.id !== f.expenseId);
    f.expenseId = undefined;
  });
}

// ---- Running costs (owner only) ----
const ExpenseIn = z.object({
  date: Day, category: z.enum(Object.keys(EXPENSE_CAT) as [ExpenseCategory, ...ExpenseCategory[]]),
  amount: Money.refine((n) => n > 0, "Amount"), description: Text(160).min(2, "What it was"),
  vehicleId: Id.optional().or(z.literal("")), method: z.enum(["card", "fuel_card", "bank", "cash"]).optional(),
});
export async function saveExpense(input: z.input<typeof ExpenseIn>): Promise<Result> {
  const p = ExpenseIn.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the cost.");
  const v = p.data;
  return act((db, { user, org }, now) => {
    mustOwn(user, org);
    if (v.vehicleId) vanOf(db, org, v.vehicleId);
    if (v.date > ymd(Date.parse(now) + 86_400_000)) no("That date is in the future.");
    return addExpense(db, org, user.name, now, { date: v.date, category: v.category, amount: Math.round(v.amount * 100) / 100, description: v.description, vehicleId: v.vehicleId || undefined, method: v.method }).id;
  });
}

export async function removeExpense(id: string): Promise<Result> {
  if (!Id.safeParse(id).success) return fail("Invalid request.");
  return act((db, { user, org }) => {
    mustOwn(user, org);
    const e = db.expenses.find((x) => x.id === id && x.rooferId === org.id) ?? no("Not found.");
    if (e.auto) no(`This came from the ${e.auto === "service" ? "van's garage visit" : "fine"} — change it there.`);
    db.expenses = db.expenses.filter((x) => x.id !== id);
  });
}

// ---- Drivers' licences ----
const LicenceIn = z.object({ workerId: Id, drives: z.boolean(), expires: OptDay, points: z.number().int().min(0).max(12), checkedAt: OptDay });
export async function saveLicence(input: z.input<typeof LicenceIn>): Promise<Result> {
  const p = LicenceIn.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the licence details.");
  const v = p.data;
  return act((db, { user, org }, now) => {
    mustManage(user, org);
    const w = db.workers.find((x) => x.id === v.workerId && x.rooferId === org.id) ?? no("Not found.");
    if (v.checkedAt && v.checkedAt > ymd(Date.parse(now))) no("The DVLA check date is in the future.");
    w.drives = v.drives;
    w.licence = v.drives ? { expires: v.expires || undefined, points: v.points, checkedAt: v.checkedAt || undefined } : w.licence;
    if (!v.drives) for (const van of db.vehicles) if (van.rooferId === org.id && van.driverId === w.id) van.driverId = undefined;
  });
}
