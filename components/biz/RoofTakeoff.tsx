"use client";
// Owner / office on a re-roof job: measure the roof → the exact materials list, worked out as they type, then
// "Save and order" sends it to the best supplier with stock in one tap (or "Just save the list").
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ruler } from "lucide-react";
import { saveRoofTakeoff } from "@/lib/biz/sitematerials-actions";
import { COVERINGS, takeoff, type CoveringSku, type TakeoffInput } from "@/lib/biz/takeoff";
import type { CatalogItem } from "./MaterialsEditor";

const box = "min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
const lab = "mb-1 block text-sm font-semibold";
const NO_S = new Set(["kg", "m", "ml"]);
const units = (n: number, u: string) => `${n.toLocaleString("en-GB")} ${n === 1 || !u || u.endsWith("s") || NO_S.has(u) ? u : `${u}s`}`;

export function RoofTakeoff({ jobId, initial, from, catalog, saved }: { jobId: string; initial: TakeoffInput; from?: string; catalog: CatalogItem[]; saved?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(!saved);
  const [v, setV] = useState<TakeoffInput>(initial);
  const [text, setText] = useState({ length: String(initial.length), depth: String(initial.depth), valleys: String(initial.valleys), abutments: String(initial.abutments) });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const item = useMemo(() => new Map(catalog.map((c) => [c.sku, c])), [catalog]);
  const sold = useMemo(() => new Set(catalog.map((c) => c.sku)), [catalog]);
  const set = <K extends keyof TakeoffInput>(k: K, x: TakeoffInput[K]) => { setV((o) => ({ ...o, [k]: x })); setMsg(null); };
  const num = (k: "length" | "depth" | "valleys" | "abutments", s: string) => { setText((t) => ({ ...t, [k]: s })); const n = Number(s.replace(",", ".")); if (s.trim() !== "" && Number.isFinite(n)) set(k, n); };
  const bad = v.length < 3 || v.length > 60 || v.depth < 3 || v.depth > 25 || v.valleys > 80 || v.abutments > 80;
  const t = useMemo(() => (bad ? null : takeoff(v, sold)), [v, sold, bad]);

  const go = (order: boolean) => start(async () => {
    setMsg(null);
    const r = await saveRoofTakeoff(jobId, v, order);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    const [ids, held] = (r.id ?? "").split("|");
    setMsg({ ok: true, text: !order ? "Saved as this job's materials list." : !ids ? "Saved. Everything on the list is already delivered or on its way." : held ? `Saved. ${ids} is waiting for the owner's OK before it goes to the supplier.` : `Saved and ordered: ${ids}. The supplier has it now.` });
    router.refresh();
  });

  if (!open) return (
    <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-edge p-3">
      <Ruler size={20} className="text-brand" aria-hidden />
      <span className="min-w-0 flex-1 text-sm">The materials list was worked out from the roof measurements{saved ? ` (${saved})` : ""}.</span>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-10 items-center rounded-lg border border-edge bg-white px-3 text-sm font-semibold text-ink">Change the measurements</button>
    </div>
  );

  return (
    <section aria-labelledby={`to-${jobId}`} className="mt-4 rounded-xl border border-brand/40 bg-brand-tint/40 p-4">
      <h3 id={`to-${jobId}`} className="flex items-center gap-2 text-base font-bold"><Ruler size={18} className="text-brand" aria-hidden /> Measure the roof: get the exact materials</h3>
      <p className="mt-1 text-sm text-mute">Enter the outside walls and the pitch. The list updates as you type{from ? `. Filled in from ${from}: check it on site` : ""}.</p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`to-cov-${jobId}`} className={lab}>Covering</label>
          <select id={`to-cov-${jobId}`} className={box} value={v.covering} onChange={(e) => { const c = e.target.value as CoveringSku; setV((o) => ({ ...o, covering: c, waste: COVERINGS[c].waste })); }}>
            {(Object.keys(COVERINGS) as CoveringSku[]).filter((c) => sold.has(c)).map((c) => <option key={c} value={c}>{COVERINGS[c].label}</option>)}
          </select>
        </div>
        <fieldset>
          <legend className={lab}>Roof ends</legend>
          <div className="flex gap-2">
            {([["gable", "Pointed (gables)"], ["hip", "Sloped (hips)"]] as const).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={v.roof === k} onClick={() => set("roof", k)} className={`min-h-11 flex-1 rounded-lg px-3 text-sm font-semibold ${v.roof === k ? "bg-brand text-white" : "border border-edge bg-white text-ink"}`}>{l}</button>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor={`to-l-${jobId}`} className={lab}>Length along the ridge (m)</label>
          <input id={`to-l-${jobId}`} className={box} inputMode="decimal" value={text.length} onChange={(e) => num("length", e.target.value)} aria-invalid={v.length < 3 || v.length > 60 || undefined} />
        </div>
        <div>
          <label htmlFor={`to-d-${jobId}`} className={lab}>Depth, front to back (m)</label>
          <input id={`to-d-${jobId}`} className={box} inputMode="decimal" value={text.depth} onChange={(e) => num("depth", e.target.value)} aria-invalid={v.depth < 3 || v.depth > 25 || undefined} />
        </div>
        <div>
          <label htmlFor={`to-p-${jobId}`} className={lab}>Pitch: {v.pitch}°</label>
          <input id={`to-p-${jobId}`} type="range" min={15} max={60} step={1} value={v.pitch} onChange={(e) => set("pitch", Number(e.target.value))} className="h-11 w-full accent-[color:var(--color-brand)]" />
        </div>
        <div>
          <label htmlFor={`to-e-${jobId}`} className={lab}>Open ends</label>
          <select id={`to-e-${jobId}`} className={box} value={v.ends} onChange={(e) => set("ends", Number(e.target.value) as 0 | 1 | 2)}>
            <option value={2}>2: detached</option><option value={1}>1: semi or end terrace</option><option value={0}>0: mid-terrace</option>
          </select>
        </div>
        <div>
          <label htmlFor={`to-c-${jobId}`} className={lab}>Chimneys</label>
          <select id={`to-c-${jobId}`} className={box} value={v.chimneys} onChange={(e) => set("chimneys", Number(e.target.value))}>
            {[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`to-w-${jobId}`} className={lab}>Extra for breakages and cuts: {v.waste}%</label>
          <input id={`to-w-${jobId}`} type="range" min={0} max={30} step={1} value={v.waste} onChange={(e) => set("waste", Number(e.target.value))} className="h-11 w-full accent-[color:var(--color-brand)]" />
        </div>
        <div>
          <label htmlFor={`to-v-${jobId}`} className={lab}>Valleys (m) <span className="font-normal text-mute">optional</span></label>
          <input id={`to-v-${jobId}`} className={box} inputMode="decimal" value={text.valleys} onChange={(e) => num("valleys", e.target.value)} />
        </div>
        <div>
          <label htmlFor={`to-a-${jobId}`} className={lab}>Where it meets a wall (m) <span className="font-normal text-mute">optional</span></label>
          <input id={`to-a-${jobId}`} className={box} inputMode="decimal" value={text.abutments} onChange={(e) => num("abutments", e.target.value)} />
        </div>
      </div>

      {bad || !t ? <p role="alert" className="mt-3 text-sm font-semibold text-bad">Walls must be 3 to 60 m long and 3 to 25 m deep.</p> : (
        <>
          <p className="mt-4 text-sm"><b>{t.geometry.area} m²</b> of roof · ridge {t.geometry.ridge} m{t.geometry.hips ? ` · hips ${t.geometry.hips} m` : ""} · eaves {t.geometry.eaves} m{t.geometry.verges ? ` · verges ${t.geometry.verges} m` : ""} · rafter {t.geometry.rafter} m</p>
          <ul className="mt-2 divide-y divide-edge rounded-lg border border-edge bg-white" aria-label="Materials worked out from the roof">
            {t.lines.map((l) => (
              <li key={l.sku} className="px-3 py-2">
                <div className="flex flex-wrap items-baseline gap-x-3"><b className="tabular">{units(l.qty, item.get(l.sku)?.unit ?? "")}</b><span>{item.get(l.sku)?.name ?? l.sku}</span></div>
                <div className="text-xs text-mute">{l.why}</div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-mute">Typical coverage at the usual headlap. Check it against the manufacturer&apos;s fixing spec for this pitch and exposure. Tile clips, underlay for valleys and anything not sold on the network aren&apos;t included. Add them to the list by hand.</p>
        </>
      )}

      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-3 rounded-lg px-3 py-2 text-sm font-semibold ${msg.ok ? "bg-good-tint text-good" : "bg-bad-tint text-bad"}`}>{msg.text}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={pending || bad} onClick={() => go(true)} className="inline-flex min-h-11 items-center rounded-lg bg-brand px-4 font-semibold text-white disabled:opacity-50">{pending ? "Saving…" : "Save and order what the site needs"}</button>
        <button type="button" disabled={pending || bad} onClick={() => go(false)} className="inline-flex min-h-11 items-center rounded-lg border border-edge bg-white px-4 font-semibold text-ink disabled:opacity-50">Just save the list</button>
        {saved && <button type="button" onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-brand">Close</button>}
      </div>
    </section>
  );
}
