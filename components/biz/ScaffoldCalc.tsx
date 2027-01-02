"use client";
// Owner / office on a job: the house's size and gutter height → every scaffold part by name, worked out as they type.
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveScaffoldPlan } from "@/lib/biz/actionplan-actions";
import { EAVES_FOR_STOREYS, scaffoldPlan, type PartGroup, type ScaffoldInput } from "@/lib/biz/scaffold";

const box = "min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
const lab = "mb-1 block text-sm font-semibold";
const GROUPS: PartGroup[] = ["Tubes", "Fittings", "Boards", "Base", "Access", "Safety", "Pavement"];
const plural = (n: number, u: string) => (n === 1 || u === "m" ? u : `${u}s`);
const toggle = (on: boolean) => `min-h-11 flex-1 rounded-lg px-3 text-sm font-semibold ${on ? "bg-brand text-white" : "border border-edge bg-white text-ink"}`;

export function ScaffoldCalc({ jobId, initial, saved, from }: { jobId: string; initial: ScaffoldInput; saved?: string; from?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(!saved);
  const [v, setV] = useState<ScaffoldInput>(initial);
  const [text, setText] = useState({ length: String(initial.length), depth: String(initial.depth), eaves: String(initial.eaves) });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof ScaffoldInput>(k: K, x: ScaffoldInput[K]) => { setV((o) => ({ ...o, [k]: x })); setMsg(null); };
  const num = (k: "length" | "depth" | "eaves", s: string) => { setText((t) => ({ ...t, [k]: s })); const n = Number(s.replace(",", ".")); if (s.trim() !== "" && Number.isFinite(n)) set(k, n); };
  const bad = v.length < 3 || v.length > 60 || v.depth < 3 || v.depth > 25 || v.eaves < 2 || v.eaves > 15;
  const plan = useMemo(() => (bad ? null : scaffoldPlan(v)), [v, bad]);
  const save = () => start(async () => {
    const r = await saveScaffoldPlan(jobId, v);
    setMsg(r.ok ? { ok: true, text: "Saved to the action plan. Approve the plan to send it to the crew and the customer." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  });

  if (!open) return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-edge p-3">
      <span aria-hidden>🏗️</span>
      <span className="min-w-0 flex-1 text-sm">Scaffold worked out{saved ? ` (${saved})` : ""}: {plan ? `${plan.summary.uprights} uprights, platform at ${plan.summary.platform} m` : ""}.</span>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-10 items-center rounded-lg border border-edge bg-white px-3 text-sm font-semibold text-ink">Change the scaffold</button>
    </div>
  );

  return (
    <section aria-labelledby={`sc-${jobId}`} className="rounded-xl border border-brand/40 bg-brand-tint/40 p-4">
      <h3 id={`sc-${jobId}`} className="text-base font-bold">🏗️ Work out the scaffold</h3>
      <p className="mt-1 text-sm text-mute">Enter the house and the gutter height: every part by name updates as you type{from ? `. Filled in from ${from}: check it on site` : ""}.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`sc-l-${jobId}`} className={lab}>Length along the ridge (m)</label>
          <input id={`sc-l-${jobId}`} className={box} inputMode="decimal" value={text.length} onChange={(e) => num("length", e.target.value)} aria-invalid={v.length < 3 || v.length > 60 || undefined} />
        </div>
        <div>
          <label htmlFor={`sc-d-${jobId}`} className={lab}>Depth, front to back (m)</label>
          <input id={`sc-d-${jobId}`} className={box} inputMode="decimal" value={text.depth} onChange={(e) => num("depth", e.target.value)} aria-invalid={v.depth < 3 || v.depth > 25 || undefined} />
        </div>
        <div>
          <label htmlFor={`sc-h-${jobId}`} className={lab}>Ground to gutter (m)</label>
          <input id={`sc-h-${jobId}`} className={box} inputMode="decimal" value={text.eaves} onChange={(e) => num("eaves", e.target.value)} aria-invalid={v.eaves < 2 || v.eaves > 15 || undefined} />
          <div className="mt-1 flex gap-2 text-xs">
            {([1, 2, 3] as const).map((n) => <button key={n} type="button" className="font-semibold text-brand underline" onClick={() => num("eaves", String(EAVES_FOR_STOREYS[n]))}>{n} floor{n > 1 ? "s" : ""} ≈ {EAVES_FOR_STOREYS[n]} m</button>)}
          </div>
        </div>
        <div>
          <label htmlFor={`sc-e-${jobId}`} className={lab}>Open ends</label>
          <select id={`sc-e-${jobId}`} className={box} value={v.ends} onChange={(e) => { const n = Number(e.target.value) as 0 | 1 | 2; setV((o) => ({ ...o, ends: n, gableLifts: n > 0 && o.roof === "gable" && o.gableLifts })); }}>
            <option value={2}>2: detached</option><option value={1}>1: semi or end terrace</option><option value={0}>0: mid-terrace</option>
          </select>
        </div>
        <fieldset>
          <legend className={lab}>Roof ends</legend>
          <div className="flex gap-2">
            {([["gable", "Pointed (gables)"], ["hip", "Sloped (hips)"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={v.roof === k} onClick={() => setV((o) => ({ ...o, roof: k, gableLifts: k === "gable" && o.ends > 0 }))} className={toggle(v.roof === k)}>{l}</button>)}
          </div>
        </fieldset>
        <div>
          <label htmlFor={`sc-p-${jobId}`} className={lab}>Pitch: {v.pitch}°</label>
          <input id={`sc-p-${jobId}`} type="range" min={15} max={60} step={1} value={v.pitch} onChange={(e) => set("pitch", Number(e.target.value))} className="h-11 w-full accent-[color:var(--color-brand)]" />
        </div>
        <fieldset>
          <legend className={lab}>Platform width</legend>
          <div className="flex gap-2">{([4, 5] as const).map((n) => <button key={n} type="button" aria-pressed={v.boards === n} onClick={() => set("boards", n)} className={toggle(v.boards === n)}>{n} boards</button>)}</div>
        </fieldset>
        <div className="grid content-start gap-2 pt-1 text-sm">
          {v.roof === "gable" && v.ends > 0 && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={v.gableLifts} onChange={(e) => set("gableLifts", e.target.checked)} /> Stepped lifts up the pointed ends, to reach the verges</label>}
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={v.pavement} onChange={(e) => set("pavement", e.target.checked)} /> Stands on the pavement or road</label>
        </div>
      </div>

      {!plan ? <p role="alert" className="mt-3 text-sm font-semibold text-bad">Walls 3 to 60 m long and 3 to 25 m deep; gutter 2 to 15 m up.</p> : (
        <>
          <p className="mt-4 text-sm"><b>{plan.summary.uprights} uprights</b> · {plan.summary.bays} bays · {plan.summary.lifts} lift{plan.summary.lifts === 1 ? "" : "s"} · platform at <b>{plan.summary.platform} m</b>{plan.summary.gableLifts ? ` · ${plan.summary.gableLifts} gable lift${plan.summary.gableLifts === 1 ? "" : "s"}` : ""} · {plan.summary.tubeMetres.toLocaleString("en-GB")} m of tube · runs: {plan.summary.runs.join(", ")}</p>
          <div className="mt-2 grid gap-3">
            {GROUPS.map((g) => { const ps = plan.parts.filter((p) => p.group === g); return ps.length ? (
              <div key={g}>
                <h4 className="mb-1 text-xs font-bold uppercase tracking-wide text-mute">{g}</h4>
                <ul className="divide-y divide-edge rounded-lg border border-edge bg-white">
                  {ps.map((p) => <li key={p.name} className="px-3 py-2"><div className="flex flex-wrap items-baseline gap-x-3"><b className="tabular">{p.qty.toLocaleString("en-GB")} {plural(p.qty, p.unit)}</b><span>{p.name}</span></div><div className="text-xs text-mute">{p.why}</div></li>)}
                </ul>
              </div>) : null; })}
          </div>
          <p className="mt-2 text-xs text-mute">An estimate for an independent tube-and-fitting scaffold with 2 m bays and 2 m lifts, to help you prepare and check the scaffolder&apos;s quote. The scaffold company&apos;s design (TG20 compliance sheet or their own design) is the final word.</p>
        </>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-3 rounded-lg px-3 py-2 text-sm font-semibold ${msg.ok ? "bg-good-tint text-good" : "bg-bad-tint text-bad"}`}>{msg.text}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={pending || bad} onClick={save} className="inline-flex min-h-11 items-center rounded-lg bg-brand px-4 font-semibold text-white disabled:opacity-50">{pending ? "Saving…" : "Save the scaffold"}</button>
        {saved && <button type="button" onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-brand">Close</button>}
      </div>
    </section>
  );
}
