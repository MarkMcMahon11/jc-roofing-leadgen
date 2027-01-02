"use client";
// The action plan, built into the 3D model: the job plays stage by stage (scaffold up, old roof off, membrane,
// battens, slates or tiles, ridge and lead, scaffold down; or brackets, rails, panels and wiring for solar) and under
// it is what that stage needs: the parts and materials with quantities, what to do and the safety rules. Tap a stage
// to jump to it. The 3D library loads only on this page; if a phone can't show 3D, the stages still list everything.
import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { captionAt, houseLine, stagesFor, type HouseSpec, type Stage } from "@/lib/roof3d";
import type { StageInfo } from "@/lib/biz/actionplan";
import type { RoofScene } from "./scene";

const plural = (n: number, u: string) => (!u ? "" : n === 1 || u === "m" || u.endsWith("s") || u === "kg" ? u : `${u}s`);

export function PlanPlayer({ spec, brand, panels, info, audience }: { spec: HouseSpec; brand: string; panels?: number; info: Record<string, StageInfo>; audience: "crew" | "home" }) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<RoofScene | null>(null);
  const [stages, setStages] = useState<Stage[]>(() => stagesFor(spec.kind, spec.chimney, panels === undefined ? "roof" : "solar"));
  const [total, setTotal] = useState(10);
  const [now, setNow] = useState<{ t: number; s: Stage | null }>({ t: 0, s: null });
  const [picked, setPicked] = useState<string | null>(null); // a stage they tapped: stays on it until they press play
  const [playing, setPlaying] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    let gone = false;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    import("./scene").then(({ createRoofScene }) => {
      if (gone || !host.current) return;
      let sc: RoofScene;
      try { sc = createRoofScene(host.current, spec, { reduced, panels }); } catch { setState("failed"); return; }
      scene.current = sc;
      setStages(sc.stages);
      setTotal(sc.total);
      let last = -1;
      sc.onTick((t, s) => { const k = Math.round(t * 10); if (k !== last || t >= sc.total) { last = k; setNow({ t, s }); setPlaying(sc.playing()); } });
      setState("ready");
      if (reduced) sc.seek(sc.total); else sc.play(0);
    }).catch(() => { if (!gone) setState("failed"); });
    return () => { gone = true; scene.current?.dispose(); scene.current = null; };
  }, [spec, panels]);

  const current = stages.find((s) => s.id === picked) ?? (state === "ready" ? now.s : null) ?? stages.find((s) => s.id === "scaffold") ?? stages[0];
  const go = (s: Stage) => {
    setPicked(s.id);
    const sc = scene.current;
    if (sc) { sc.pause(); sc.seek(s.from + (s.to - s.from) * 0.9); setPlaying(false); }
  };
  const toggle = () => {
    const sc = scene.current;
    if (!sc) return;
    if (sc.playing()) { sc.pause(); setPlaying(false); return; }
    const from = picked ? stages.find((s) => s.id === picked)?.from : undefined;
    setPicked(null);
    if (now.t >= total) sc.play(0); else sc.play(from);
    setPlaying(true);
  };
  const here = info[current.id] ?? { items: [], notes: [] };
  const n = stages.findIndex((s) => s.id === current.id) + 1;

  return (
    <section aria-label={audience === "crew" ? "The action plan in 3D" : "The plan for your home in 3D"} className="overflow-hidden rounded-2xl border border-edge bg-card">
      <div className="relative aspect-[16/10] w-full bg-[#cfe2f1]" role="img" aria-label={`3D model of the house (${houseLine(spec)}) with the work shown stage by stage. Drag to turn it round.`}>
        <div ref={host} className="absolute inset-0" />
        {state === "loading" && <p role="status" className="absolute inset-0 grid place-items-center text-sm font-semibold text-[#0f1720]">Building the house…</p>}
        {state === "failed" && <p className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-[#0f1720]">This phone or browser can&apos;t show 3D here. Every stage is listed below.</p>}
        {state === "ready" && <>
          <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: "rgba(255,255,255,0.92)", color: "#0f1720" }}>{brand}</span>
          <span className="pointer-events-none absolute bottom-3 left-2.5 max-w-[calc(100%-1.25rem)] rounded-full bg-[#0f1720]/80 px-3 py-1.5 text-[0.8125rem] font-semibold text-white">{picked ? current.title : now.s ? captionAt(now.s, now.t) : current.title}</span>
        </>}
      </div>
      <div className="h-1.5 bg-brand-tint"><div className="h-full bg-brand" style={{ width: `${Math.min(100, ((picked ? current.to : now.t) / total) * 100)}%` }} /></div>

      <div className="p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {state === "ready" && <button type="button" onClick={toggle} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-dark">
            {playing ? <><Pause size={16} aria-hidden />Pause</> : now.t >= total && !picked ? <><RotateCcw size={16} aria-hidden />Watch again</> : <><Play size={16} aria-hidden />Play</>}
          </button>}
          <span className="text-xs text-mute">Tap a stage to see what it needs.</span>
        </div>
        <ol className="mt-2 flex gap-1.5 overflow-x-auto pb-1" aria-label="Stages">
          {stages.map((s, i) => (
            <li key={s.id} className="shrink-0">
              <button type="button" aria-current={s.id === current.id ? "step" : undefined} onClick={() => go(s)} className={`min-h-11 rounded-full border-[1.5px] px-3 text-sm font-semibold ${s.id === current.id ? "border-brand bg-brand text-white" : "border-edge bg-card text-ink hover:border-brand/60"}`}>{i + 1}. {s.title}</button>
            </li>
          ))}
        </ol>

        <div className="mt-3 rounded-xl border border-edge p-3" aria-live="polite">
          <h3 className="font-bold">Stage {n} of {stages.length}: {current.title}</h3>
          <p className="mt-0.5 text-sm text-mute">{current.text}</p>
          {here.items.length > 0 && (
            <>
              <h4 className="mt-3 text-xs font-bold uppercase tracking-wide text-mute">{audience === "crew" ? "What you need for this stage" : "What goes on"}</h4>
              <ul className="mt-1 divide-y divide-edge">
                {here.items.map((m) => <li key={m.name} className="flex gap-3 py-1.5 text-sm"><b className="w-28 shrink-0 tabular">{m.qty.toLocaleString("en-GB")} {plural(m.qty, m.unit)}</b><span className="min-w-0">{m.name}{audience === "crew" && m.why ? <span className="block text-xs text-mute">{m.why}</span> : null}</span></li>)}
              </ul>
            </>
          )}
          {here.notes.filter(Boolean).length > 0 && (
            <>
              <h4 className="mt-3 text-xs font-bold uppercase tracking-wide text-mute">{audience === "crew" ? "How, and staying safe" : "Good to know"}</h4>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{here.notes.filter(Boolean).map((x) => <li key={x}>{x}</li>)}</ul>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
