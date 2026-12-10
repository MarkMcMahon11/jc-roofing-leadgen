"use client";
import { useState } from "react";
import type { Expense, ExpenseCategory, Fine, Vehicle, Worker } from "@/lib/types";
import { addFine, addService, nameDriver, saveExpense, saveLicence, saveVan, setServiceStatus, updateMileage } from "@/lib/biz/fleet-actions";
import { EXPENSE_CAT, FINE_TYPE, SERVICE_TYPE } from "@/lib/biz/fleet";
import { btnGhost, btnPrimary, input, label } from "@/components/ui";
import { useSave } from "@/components/biz/safety/useSave";

const Err = ({ err }: { err: string }) => (err ? <p role="alert" className="mt-2 text-sm text-bad">{err}</p> : null);
const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(/[£,\s]/g, "")));
const optNum = (s: string) => (s.trim() === "" ? undefined : Number(s.replace(/[,\s]/g, "")));
type Driver = Pick<Worker, "id" | "name">;
type Ch = React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>;

function Field({ id, text, children, wide }: { id: string; text: string; children: React.ReactNode; wide?: boolean }) {
  return <div className={wide ? "sm:col-span-2" : ""}><label className={label} htmlFor={id}>{text}</label>{children}</div>;
}

export function VanForm({ van, drivers, today }: { van?: Vehicle; drivers: Driver[]; today: string }) {
  const blank = { reg: "", make: "", model: "", year: "", kind: "Van" as Vehicle["kind"], fuel: "Diesel" as Vehicle["fuel"], mileage: "", nextServiceMiles: "", nextServiceDate: "", mot: "", tax: "", insurance: "", breakdown: "", driverId: "", notes: "" };
  const init = van ? { reg: van.reg, make: van.make, model: van.model, year: van.year ? String(van.year) : "", kind: van.kind, fuel: van.fuel, mileage: String(van.mileage), nextServiceMiles: van.nextServiceMiles ? String(van.nextServiceMiles) : "", nextServiceDate: van.nextServiceDate ?? "", mot: van.docs.mot, tax: van.docs.tax, insurance: van.docs.insurance, breakdown: van.docs.breakdown ?? "", driverId: van.driverId ?? "", notes: van.notes ?? "" } : blank;
  const [f, setF] = useState(init);
  const { pending, err, run } = useSave();
  const k = van?.id ?? "new";
  const set = (key: keyof typeof f) => (e: Ch) => setF({ ...f, [key]: e.target.value });
  return (
    <details>
      <summary className={van ? "inline-flex min-h-10 cursor-pointer items-center text-sm font-medium text-brand" : `${btnPrimary} cursor-pointer list-none`}>{van ? "Edit van details" : "+ Add a van"}</summary>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id={`vr-${k}`} text="Registration"><input id={`vr-${k}`} className={`${input} uppercase`} value={f.reg} onChange={set("reg")} autoCapitalize="characters" placeholder="SN70 XKR" /></Field>
        <Field id={`vy-${k}`} text="Year (optional)"><input id={`vy-${k}`} className={input} inputMode="numeric" value={f.year} onChange={set("year")} /></Field>
        <Field id={`vm-${k}`} text="Make"><input id={`vm-${k}`} className={input} value={f.make} onChange={set("make")} placeholder="Ford" /></Field>
        <Field id={`vo-${k}`} text="Model"><input id={`vo-${k}`} className={input} value={f.model} onChange={set("model")} placeholder="Transit Custom" /></Field>
        <Field id={`vk-${k}`} text="Type"><select id={`vk-${k}`} className={input} value={f.kind} onChange={set("kind")}>{["Van", "Pickup", "Tipper", "Flatbed", "Car"].map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field id={`vf-${k}`} text="Fuel"><select id={`vf-${k}`} className={input} value={f.fuel} onChange={set("fuel")}>{["Diesel", "Petrol", "Electric", "Hybrid"].map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field id={`vmi-${k}`} text="Mileage now"><input id={`vmi-${k}`} className={input} inputMode="numeric" value={f.mileage} onChange={set("mileage")} /></Field>
        <Field id={`vd-${k}`} text="Usual driver"><select id={`vd-${k}`} className={input} value={f.driverId} onChange={set("driverId")}><option value="">Nobody in particular</option>{drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
        <Field id={`vmo-${k}`} text="MOT runs out"><input id={`vmo-${k}`} type="date" className={input} value={f.mot} onChange={set("mot")} /></Field>
        <Field id={`vt-${k}`} text="Vehicle tax due"><input id={`vt-${k}`} type="date" className={input} value={f.tax} onChange={set("tax")} /></Field>
        <Field id={`vi-${k}`} text="Insurance renews"><input id={`vi-${k}`} type="date" className={input} value={f.insurance} onChange={set("insurance")} /></Field>
        <Field id={`vb-${k}`} text="Breakdown cover renews (optional)"><input id={`vb-${k}`} type="date" className={input} value={f.breakdown} onChange={set("breakdown")} /></Field>
        <Field id={`vsm-${k}`} text="Next service at (miles)"><input id={`vsm-${k}`} className={input} inputMode="numeric" value={f.nextServiceMiles} onChange={set("nextServiceMiles")} /></Field>
        <Field id={`vsd-${k}`} text="…or by (date)"><input id={`vsd-${k}`} type="date" className={input} value={f.nextServiceDate} min={van ? undefined : today} onChange={set("nextServiceDate")} /></Field>
        <Field id={`vn-${k}`} text="Notes (optional)" wide><textarea id={`vn-${k}`} className={`${input} min-h-20 py-2`} value={f.notes} onChange={set("notes")} placeholder="Racking, ladders, tracker…" /></Field>
      </div>
      <button type="button" className={`${btnPrimary} mt-3`} disabled={pending} onClick={() => run(
        () => saveVan({ id: van?.id, reg: f.reg, make: f.make, model: f.model, year: optNum(f.year), kind: f.kind, fuel: f.fuel, mileage: num(f.mileage), nextServiceMiles: optNum(f.nextServiceMiles), nextServiceDate: f.nextServiceDate, mot: f.mot, tax: f.tax, insurance: f.insurance, breakdown: f.breakdown, driverId: f.driverId, notes: f.notes }),
        () => { if (!van) setF(blank); },
      )}>{pending ? "Saving…" : van ? "Save changes" : "Add van"}</button>
      <Err err={err} />
    </details>
  );
}

export function MileageForm({ van }: { van: Pick<Vehicle, "id" | "mileage"> }) {
  const [m, setM] = useState("");
  const { pending, err, run } = useSave();
  return (
    <div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1"><label className={label} htmlFor={`mi-${van.id}`}>Today&apos;s mileage</label><input id={`mi-${van.id}`} className={input} inputMode="numeric" placeholder={van.mileage.toLocaleString("en-GB")} value={m} onChange={(e) => setM(e.target.value)} /></div>
        <button type="button" className={btnGhost} disabled={pending || !m} onClick={() => run(() => updateMileage(van.id, num(m)), () => setM(""))}>{pending ? "Saving…" : "Update"}</button>
      </div>
      <Err err={err} />
    </div>
  );
}

export function ServiceForm({ vehicleId, mileage, today }: { vehicleId: string; mileage: number; today: string }) {
  const blank = { type: "service" as keyof typeof SERVICE_TYPE, description: "", garage: "", date: today, cost: "", mileage: "" };
  const [f, setF] = useState(blank);
  const { pending, err, run } = useSave();
  const set = (key: keyof typeof f) => (e: Ch) => setF({ ...f, [key]: e.target.value });
  return (
    <details>
      <summary className="inline-flex min-h-10 cursor-pointer items-center text-sm font-medium text-brand">+ Book it in at a garage</summary>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="st" text="What for"><select id="st" className={input} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as typeof f.type, description: f.description || (e.target.value === "mot" ? "MOT test" : "") })}>{Object.entries(SERVICE_TYPE).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
        <Field id="sdate" text="Date"><input id="sdate" type="date" className={input} value={f.date} onChange={set("date")} /></Field>
        <Field id="sdesc" text="What's being done" wide><input id="sdesc" className={input} value={f.description} onChange={set("description")} placeholder="Full service and oil change" /></Field>
        <Field id="sg" text="Garage"><input id="sg" className={input} value={f.garage} onChange={set("garage")} /></Field>
        <Field id="sc" text="Quoted cost £"><input id="sc" className={input} inputMode="decimal" value={f.cost} onChange={set("cost")} /></Field>
        <Field id="sm" text="Mileage (optional)"><input id="sm" className={input} inputMode="numeric" placeholder={mileage.toLocaleString("en-GB")} value={f.mileage} onChange={set("mileage")} /></Field>
      </div>
      <button type="button" className={`${btnPrimary} mt-3`} disabled={pending} onClick={() => run(
        () => addService({ vehicleId, type: f.type, description: f.description, garage: f.garage, date: f.date, cost: num(f.cost || "0"), mileage: optNum(f.mileage) }),
        () => setF(blank),
      )}>{pending ? "Saving…" : "Book it in"}</button>
      <Err err={err} />
    </details>
  );
}

/** Mark a garage visit done — with the final bill, which goes to running costs. */
export function ServiceDone({ id, cost }: { id: string; cost: number }) {
  const [c, setC] = useState(String(cost));
  const { pending, err, run } = useSave();
  return (
    <div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-32"><label className={label} htmlFor={`sd-${id}`}>Final bill £</label><input id={`sd-${id}`} className={input} inputMode="decimal" value={c} onChange={(e) => setC(e.target.value)} /></div>
        <button type="button" className={btnPrimary} disabled={pending} onClick={() => run(() => setServiceStatus(id, "done", num(c)))}>{pending ? "Saving…" : "Done — van's back"}</button>
      </div>
      <Err err={err} />
    </div>
  );
}

export function FineForm({ vans, drivers, today }: { vans: Pick<Vehicle, "id" | "reg" | "driverId">[]; drivers: Driver[]; today: string }) {
  const plus = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const blank = { vehicleId: vans[0]?.id ?? "", date: today, ref: "", type: "parking" as Fine["type"], description: "", location: "", points: "0", amount: "", nameBy: plus(28), discountBy: plus(14), workerId: "" };
  const [f, setF] = useState(blank);
  const { pending, err, run } = useSave();
  const set = (key: keyof typeof f) => (e: Ch) => setF({ ...f, [key]: e.target.value });
  // The 28 days to name the driver (and usually 14 at the reduced rate) count from the date of the notice.
  const setDate = (e: Ch) => { const d = e.target.value; const base = Date.parse(`${d}T12:00:00Z`); if (Number.isNaN(base)) return setF({ ...f, date: d }); const p = (n: number) => new Date(base + n * 86_400_000).toISOString().slice(0, 10); setF({ ...f, date: d, nameBy: p(28), discountBy: p(14) }); };
  if (!vans.length) return <p className="text-sm text-mute">Add a van first.</p>;
  return (
    <details>
      <summary className={`${btnPrimary} cursor-pointer list-none`}>+ Add a fine</summary>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="fv" text="Van"><select id="fv" className={input} value={f.vehicleId} onChange={set("vehicleId")}>{vans.map((v) => <option key={v.id} value={v.id}>{v.reg}</option>)}</select></Field>
        <Field id="fd" text="Date on the notice"><input id="fd" type="date" className={input} value={f.date} onChange={setDate} /></Field>
        <Field id="fr" text="Fine / notice reference"><input id="fr" className={input} value={f.ref} onChange={set("ref")} /></Field>
        <Field id="ft" text="Type"><select id="ft" className={input} value={f.type} onChange={set("type")}>{Object.entries(FINE_TYPE).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
        <Field id="fdesc" text="What for" wide><input id="fdesc" className={input} value={f.description} onChange={set("description")} placeholder="Parked on double yellow lines" /></Field>
        <Field id="fl" text="Where"><input id="fl" className={input} value={f.location} onChange={set("location")} /></Field>
        <Field id="fa" text="Amount due £"><input id="fa" className={input} inputMode="decimal" value={f.amount} onChange={set("amount")} /></Field>
        <Field id="fp" text="Penalty points"><input id="fp" className={input} inputMode="numeric" value={f.points} onChange={set("points")} /></Field>
        <Field id="fw" text="Who was driving (if you know)"><select id="fw" className={input} value={f.workerId} onChange={set("workerId")}><option value="">Usual driver / not sure yet</option>{drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
        <Field id="fn" text="Name the driver by"><input id="fn" type="date" className={input} value={f.nameBy} onChange={set("nameBy")} /></Field>
        <Field id="fdis" text="Reduced rate until (optional)"><input id="fdis" type="date" className={input} value={f.discountBy} onChange={set("discountBy")} /></Field>
      </div>
      <button type="button" className={`${btnPrimary} mt-3`} disabled={pending} onClick={() => run(
        () => addFine({ vehicleId: f.vehicleId, date: f.date, ref: f.ref, type: f.type, description: f.description, location: f.location, points: num(f.points || "0"), amount: num(f.amount), nameBy: f.nameBy, discountBy: f.discountBy, workerId: f.workerId }),
        () => setF(blank),
      )}>{pending ? "Saving…" : "Add fine"}</button>
      <Err err={err} />
    </details>
  );
}

export function NameDriverForm({ fine, drivers }: { fine: Pick<Fine, "id" | "workerId" | "points">; drivers: Driver[] }) {
  const [w, setW] = useState(fine.workerId ?? "");
  const { pending, err, run } = useSave();
  return (
    <div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1"><label className={label} htmlFor={`nd-${fine.id}`}>Who was driving</label><select id={`nd-${fine.id}`} className={input} value={w} onChange={(e) => setW(e.target.value)}><option value="">Pick the driver…</option>{drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
        <button type="button" className={btnPrimary} disabled={pending || !w} onClick={() => run(() => nameDriver(fine.id, w))}>{pending ? "Saving…" : "Driver named"}</button>
      </div>
      {fine.points > 0 && <p className="mt-1 text-xs text-mute">{fine.points} point{fine.points === 1 ? "" : "s"} will go on their licence record.</p>}
      <Err err={err} />
    </div>
  );
}

export function ExpenseForm({ vans, today }: { vans: Pick<Vehicle, "id" | "reg">[]; today: string }) {
  const blank = { date: today, category: "fuel" as ExpenseCategory, amount: "", description: "", vehicleId: "", method: "card" as NonNullable<Expense["method"]> };
  const [f, setF] = useState(blank);
  const { pending, err, run } = useSave();
  const set = (key: keyof typeof f) => (e: Ch) => setF({ ...f, [key]: e.target.value });
  return (
    <details>
      <summary className={`${btnPrimary} cursor-pointer list-none`}>+ Add a cost</summary>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="xd" text="Date"><input id="xd" type="date" className={input} value={f.date} onChange={set("date")} /></Field>
        <Field id="xc" text="What kind"><select id="xc" className={input} value={f.category} onChange={set("category")}>{Object.entries(EXPENSE_CAT).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
        <Field id="xa" text="Amount £ (as paid, inc VAT)"><input id="xa" className={input} inputMode="decimal" value={f.amount} onChange={set("amount")} /></Field>
        <Field id="xm" text="Paid by"><select id="xm" className={input} value={f.method} onChange={set("method")}><option value="card">Company card</option><option value="fuel_card">Fuel card</option><option value="bank">Bank transfer / direct debit</option><option value="cash">Cash</option></select></Field>
        <Field id="xdesc" text="What it was" wide><input id="xdesc" className={input} value={f.description} onChange={set("description")} placeholder="Diesel, Shell Dumfries" /></Field>
        <Field id="xv" text="Van (optional)"><select id="xv" className={input} value={f.vehicleId} onChange={set("vehicleId")}><option value="">Not for one van</option>{vans.map((v) => <option key={v.id} value={v.id}>{v.reg}</option>)}</select></Field>
      </div>
      <button type="button" className={`${btnPrimary} mt-3`} disabled={pending} onClick={() => run(
        () => saveExpense({ date: f.date, category: f.category, amount: num(f.amount), description: f.description, vehicleId: f.vehicleId, method: f.method }),
        () => setF(blank),
      )}>{pending ? "Saving…" : "Add cost"}</button>
      <Err err={err} />
    </details>
  );
}

export function LicenceForm({ worker }: { worker: Pick<Worker, "id" | "drives" | "licence"> }) {
  const init = { drives: !!worker.drives, expires: worker.licence?.expires ?? "", points: String(worker.licence?.points ?? 0), checkedAt: worker.licence?.checkedAt ?? "" };
  const [f, setF] = useState(init);
  const { pending, err, run } = useSave();
  const k = worker.id;
  return (
    <details className="mt-1">
      <summary className="inline-flex min-h-10 cursor-pointer items-center text-sm font-medium text-brand">{worker.drives ? "Driving licence" : "+ Allowed to drive the vans?"}</summary>
      <label className="mt-2 flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={f.drives} onChange={(e) => setF({ ...f, drives: e.target.checked })} /> Drives the company vans</label>
      {f.drives && (
        <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field id={`le-${k}`} text="Photocard expires"><input id={`le-${k}`} type="date" className={input} value={f.expires} onChange={(e) => setF({ ...f, expires: e.target.value })} /></Field>
          <Field id={`lp-${k}`} text="Penalty points"><input id={`lp-${k}`} className={input} inputMode="numeric" value={f.points} onChange={(e) => setF({ ...f, points: e.target.value })} /></Field>
          <Field id={`lc-${k}`} text="Last checked with DVLA"><input id={`lc-${k}`} type="date" className={input} value={f.checkedAt} onChange={(e) => setF({ ...f, checkedAt: e.target.value })} /></Field>
        </div>
      )}
      <button type="button" className={`${btnPrimary} mt-3`} disabled={pending} onClick={() => run(() => saveLicence({ workerId: worker.id, drives: f.drives, expires: f.expires, points: num(f.points || "0"), checkedAt: f.checkedAt }))}>{pending ? "Saving…" : "Save licence"}</button>
      {f.drives && <p className="mt-1 text-xs text-mute">Check at gov.uk/view-driving-licence with a code from the driver, every 6 months.</p>}
      <Err err={err} />
    </details>
  );
}
