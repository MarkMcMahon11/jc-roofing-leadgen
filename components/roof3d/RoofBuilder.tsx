"use client";
// "See your new roof go on": the customer builds a 3D model of a home like theirs in a few taps (a photo matches the
// wall colour), then watches the whole re-roof as a 10-second timelapse: scaffold up, strip, timbers, membrane,
// battens, slates or tiles course by course, ridge and lead, scaffold down. They can turn it round, replay it and save
// it as a video. They can also measure their house for a closer price (worked out again on the server). For a solar
// quote it shows their panels going on instead: brackets, rails, then the panels on the side of the roof that gets the
// most sun, and how many of them fit on a roof that size. The 3D library loads only when they open it.
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Box, ChevronRight, Download, Pause, Play, RotateCcw, Share2, Video } from "lucide-react";
import {
  FORMS, PITCHES, ROOFS, SIZE_LIMITS, STEP_M, WALLS, captionAt, guessSpec, houseLine, panelLayout, panelsFor, pitchOf, roofArea, sizeOf, stageAt, stagesFor, wallFromPixels, wallMetres,
  type HouseSpec, type Stage, type Wall,
} from "@/lib/roof3d";
import type { PageEstimate } from "@/lib/types";
import { saveHouse } from "@/lib/biz/roof3d-actions";
import type { RoofScene } from "./scene";

type Props = {
  brand: string; // the roofer's short name, shown on the model and the video
  roofLabel: string; // e.g. "Natural slate, blue-grey"
  kind: "slate" | "tile";
  colour: string;
  solar?: { kw: number }; // a solar quote: their panels go on instead of a new roof (kW from their quote)
  propertyType?: string;
  photo?: string; // a photo they already sent with their enquiry (same site), to match the walls
  token?: string; // their enquiry: the home they build is kept with it for the roofer
  saved?: HouseSpec;
  startOpen?: boolean;
  roofM2?: number; // the size their price uses
  measured?: boolean; // ...measured from the air (then there's nothing for them to measure)
  onPrice?: (e: PageEstimate) => void; // their measurements changed the price (else the page is refreshed)
};
const gbp = (n: number) => `£${n.toLocaleString("en-GB")}`;

export function RoofBuilder(p: Props) {
  const [open, setOpen] = useState(!!p.startOpen);
  const [view, setView] = useState(!!p.saved);
  const [spec, setSpec] = useState<HouseSpec>(() => ({ ...(p.saved ?? guessSpec(p)), ...(p.solar && p.saved ? {} : { kind: p.kind, colour: p.colour }) }));
  const panels = p.solar ? panelsFor(p.solar.kw) : undefined;
  const [news, setNews] = useState<{ text: string; bad?: boolean } | null>(null);
  const router = useRouter();
  // Measured from the air: draw a home of their type scaled to that roof's area
  const drawn = useMemo(() => (p.measured && p.roofM2 && !spec.size ? { ...spec, size: sizeOf(spec, p.roofM2) } : spec), [spec, p.measured, p.roofM2]);
  const roofNote = p.measured && p.roofM2 ? `About ${p.roofM2} m², measured from the air`
    : spec.size ? `About ${roofArea(spec, spec.size)} m², from your measurements`
    : p.roofM2 ? `About ${p.roofM2} m², a typical size for your house type` : "";
  const build = async (s: HouseSpec) => {
    setSpec(s); setView(true); setNews(null);
    if (!p.token) return;
    const r = await saveHouse(p.token, s).catch(() => null);
    if (!r?.ok) { setNews({ text: "We couldn't save your changes just now, so your price hasn't changed. Tap Change my home, then Build my home in 3D to try again.", bad: true }); return; } // whatever changed (measured, or measurements taken off)
    if (r.estimate && r.estimate.low != null && r.estimate.high != null) {
      setNews({ text: `Your price is updated to ${gbp(r.estimate.low)} – ${gbp(r.estimate.high)}, for a roof of about ${r.estimate.roofM2} m².` });
      if (p.onPrice) p.onPrice(r.estimate); else router.refresh();
    }
  };
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-3 rounded-2xl border border-edge bg-card px-3.5 py-3 text-left hover:border-brand/60">
        <span aria-hidden className="grid size-11 flex-none place-items-center rounded-xl bg-brand-tint text-brand"><Box size={22} /></span>
        <span className="min-w-0 flex-1"><span className="block font-semibold leading-snug">{p.solar ? "See your solar panels go on" : "See your new roof go on"}</span><span className="block text-[0.8125rem] text-mute">{p.solar ? "Build your home in 3D, pick the sunny side, and watch your panels go on in 10 seconds." : "Build your home in 3D, measure your roof, and watch the whole job in 10 seconds."}</span></span>
        <ChevronRight size={18} aria-hidden className="flex-none text-mute" />
      </button>
    );
  }
  return (
    <section aria-labelledby="r3d-h" className="rounded-2xl border border-edge bg-card p-3.5">
      <h3 id="r3d-h" className="font-semibold">{p.solar ? "See your solar panels go on" : "See your new roof go on"}</h3>
      {view ? <Viewer spec={drawn} brand={p.brand} roofNote={roofNote} news={news} panels={panels} kw={p.solar?.kw} onChange={() => setView(false)} />
        : <Setup spec={spec} setSpec={setSpec} photo={p.photo} roofLabel={p.roofLabel} brand={p.brand} roofM2={p.roofM2} measured={p.measured} solar={p.solar} onBuild={build} />}
    </section>
  );
}

type SetupProps = { spec: HouseSpec; setSpec: (s: HouseSpec) => void; photo?: string; roofLabel: string; brand: string; roofM2?: number; measured?: boolean; solar?: { kw: number }; onBuild: (s: HouseSpec) => void };
function Setup({ spec, setSpec, photo, roofLabel, brand, roofM2, measured, solar, onBuild }: SetupProps) {
  const [pic, setPic] = useState<string | undefined>(photo);
  const [note, setNote] = useState("");
  const mine = useRef<string | null>(null);
  const set = (x: Partial<HouseSpec>) => setSpec({ ...spec, ...x });
  // Match the walls from a photo (theirs, or one they sent with the enquiry). Nothing is uploaded.
  const match = (src: string, fromSent: boolean) => {
    const img = new Image();
    img.onload = () => {
      const w = 160, h = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * 160));
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const g = c.getContext("2d", { willReadFrequently: true });
      if (!g) return;
      g.drawImage(img, 0, 0, w, h);
      try {
        const wall = wallFromPixels(g.getImageData(0, 0, w, h).data, w, h);
        setSpec({ ...spec, wall, wallFromPhoto: true });
        setNote(`Walls matched from ${fromSent ? "the photo you sent" : "your photo"}: ${WALLS.find((x) => x[0] === wall)![1].toLowerCase()}. Change it below if it's not right.`);
      } catch { setNote("Couldn't read the colours from that photo. Pick your walls below."); }
    };
    img.onerror = () => setNote("Couldn't open that photo. Pick your walls below.");
    img.src = src;
  };
  useEffect(() => () => { if (mine.current) URL.revokeObjectURL(mine.current); }, []);
  const choose = (f: File | undefined) => {
    if (!f || !f.type.startsWith("image/")) return;
    if (mine.current) URL.revokeObjectURL(mine.current);
    const u = URL.createObjectURL(f);
    mine.current = u;
    setPic(u);
    match(u, false);
  };
  const chip = (on: boolean) => `min-h-11 rounded-full border-[1.5px] px-3.5 text-sm font-semibold ${on ? "border-brand bg-brand-tint text-brand" : "border-edge bg-card text-ink hover:border-brand/60"}`;
  return (
    <div className="mt-1 space-y-4">
      <p className="text-[0.8125rem] text-mute">A few taps and we&apos;ll build a model of a home like yours, then show {brand} {solar ? "fitting your solar panels" : "putting your new roof on"}, step by step.</p>
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- a local preview (blob: URL), not a page image */}
        {pic ? <img src={pic} alt="Your house" className="size-16 flex-none rounded-xl border border-edge object-cover" /> : <span aria-hidden className="grid size-16 flex-none place-items-center rounded-xl border border-dashed border-edge text-mute"><Box size={22} /></span>}
        <div className="min-w-0 flex-1">
          <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-edge bg-card px-3.5 text-sm font-semibold hover:border-brand/60">
            {pic ? "Use a different photo" : "Add a photo of your house"}
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <p className="mt-1 text-xs text-mute">Optional. The front of the house is best. It stays on your phone and is only used to match your wall colour.</p>
          {photo && !note && pic === photo && <button type="button" className="mt-1 min-h-11 text-sm font-semibold text-brand underline" onClick={() => match(photo, true)}>Match my walls from the photo I sent</button>}
        </div>
      </div>
      {note && <p role="status" className="rounded-xl bg-brand-tint px-3 py-2 text-[0.8125rem]">{note}</p>}
      <Group label="Your home">{FORMS.map(([v, l]) => <button key={v} type="button" aria-pressed={spec.form === v} className={chip(spec.form === v)} onClick={() => set({ form: v, storeys: v === "bungalow" ? 1 : spec.storeys === 1 ? 2 : spec.storeys })}>{l}</button>)}</Group>
      {spec.form !== "bungalow" && <Group label="Floors">{([1, 2, 3] as const).map((n) => <button key={n} type="button" aria-pressed={spec.storeys === n} className={chip(spec.storeys === n)} onClick={() => set({ storeys: n })}>{n}</button>)}</Group>}
      <Group label="Roof shape">
        {ROOFS.map(([v, l, sub]) => (
          <button key={v} type="button" aria-pressed={spec.roof === v} onClick={() => set({ roof: v })} className={`flex min-h-12 flex-1 basis-36 items-center gap-2 rounded-xl border-[1.5px] px-2.5 py-2 text-left ${spec.roof === v ? "border-brand bg-brand-tint" : "border-edge bg-card hover:border-brand/60"}`}>
            <RoofIcon hip={v === "hip"} />
            <span className="min-w-0"><span className="block text-sm font-semibold">{l}</span><span className="block text-xs text-mute">{sub}</span></span>
          </button>
        ))}
      </Group>
      {solar && <>
        <Group label="Your roof is covered in">
          {SOLAR_ROOFS.map(([kind, colour, label]) => <button key={label} type="button" aria-pressed={spec.kind === kind && spec.colour === colour} className={chip(spec.kind === kind && spec.colour === colour)} onClick={() => set({ kind, colour })}>{label}</button>)}
        </Group>
        <div>
          <Group label="Which side of the roof gets the most sun?">
            {([["front", "Front (street side)"], ["back", "Back"], [undefined, "Not sure"]] as const).map(([v, l]) => <button key={l} type="button" aria-pressed={spec.sun === v} className={chip(spec.sun === v)} onClick={() => set({ sun: v })}>{l}</button>)}
          </Group>
          <p className="mt-1 text-xs text-mute">Panels go on the side that gets the sun in the middle of the day{spec.sun ? "" : ". Not sure? We'll show the front, and check at the survey"}.</p>
        </div>
      </>}
      <Group label="How steep is your roof?">
        {PITCHES.map(([v, l, deg]) => (
          <button key={v} type="button" aria-pressed={pitchOf(spec) === v} onClick={() => set({ pitch: v })} className={`${chip(pitchOf(spec) === v)} inline-flex items-center gap-1.5`}>
            <PitchIcon deg={deg} />{l}<span className="sr-only"> (about {deg} degrees)</span>
          </button>
        ))}
      </Group>
      {measured && roofM2 ? (
        <p className="rounded-xl bg-brand-tint px-3 py-2 text-[0.8125rem]"><b className="font-semibold">Your roof: about {roofM2} m²</b>, measured from the air. The model is drawn to match.</p>
      ) : <Measure spec={spec} setSpec={setSpec} typical={roofM2} panels={solar ? panelsFor(solar.kw) : undefined} />}
      <Group label="Chimney">{[true, false].map((c) => <button key={String(c)} type="button" aria-pressed={spec.chimney === c} className={chip(spec.chimney === c)} onClick={() => set({ chimney: c })}>{c ? "Yes" : "No"}</button>)}</Group>
      <Group label="Walls">
        {WALLS.map(([v, l, hex]) => (
          <button key={v} type="button" aria-pressed={spec.wall === v} onClick={() => set({ wall: v as Wall, wallFromPhoto: false })} className={`flex min-h-11 items-center gap-2 rounded-full border-[1.5px] py-1 pl-1.5 pr-3 text-[0.8125rem] font-semibold ${spec.wall === v ? "border-brand bg-brand-tint text-brand" : "border-edge bg-card text-ink"}`}>
            <span aria-hidden className="size-6 rounded-full border border-black/15" style={{ background: hex }} />{l}
          </button>
        ))}
      </Group>
      {solar ? <p className="text-sm"><span className="text-mute">Your system:</span> <b>{solar.kw} kW, about {panelsFor(solar.kw)} panels</b> <span className="text-mute">(from your quote)</span></p>
        : <p className="text-sm"><span className="text-mute">New roof:</span> <b>{roofLabel}</b> <span className="text-mute">(from your quote)</span></p>}
      <button type="button" onClick={() => onBuild(spec)} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-base font-semibold text-white hover:bg-brand-dark"><Play size={18} aria-hidden />Build my home in 3D</button>
    </div>
  );
}

/** Just the 3D timelapse of a home that's already known (the job's action plan), with no editing. */
export function RoofPlayer({ spec, brand }: { spec: HouseSpec; brand: string }) {
  return <Viewer spec={spec} brand={brand} roofNote="" news={null} />;
}

function Viewer({ spec, brand, roofNote, news, panels, kw, onChange }: { spec: HouseSpec; brand: string; roofNote: string; news: { text: string; bad?: boolean } | null; panels?: number; kw?: number; onChange?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<RoofScene | null>(null);
  const [stages, setStages] = useState<Stage[]>([]);
  const [total, setTotal] = useState(10);
  const [now, setNow] = useState<{ t: number; s: Stage | null }>({ t: 0, s: null });
  const [playing, setPlaying] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [video, setVideo] = useState<{ state: "idle" | "recording" | "done"; file?: File; url?: string }>({ state: "idle" });
  const canRecord = typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && "captureStream" in HTMLCanvasElement.prototype;

  useEffect(() => {
    let gone = false;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fail = () => { setStages(stagesFor(spec.kind, spec.chimney, panels === undefined ? "roof" : "solar")); setState("failed"); }; // still list the steps
    import("./scene").then(({ createRoofScene }) => {
      if (gone || !host.current) return;
      let sc: RoofScene;
      try { sc = createRoofScene(host.current, spec, { reduced, panels }); } catch { fail(); return; }
      scene.current = sc;
      setStages(sc.stages);
      setTotal(sc.total);
      let last = -1;
      sc.onTick((t, s) => {
        // update the words ~10 times a second, not every frame
        const k = Math.round(t * 10);
        if (k !== last || t >= sc.total) { last = k; setNow({ t, s }); setPlaying(sc.playing()); }
      });
      setState("ready");
      if (reduced) sc.seek(sc.total); else sc.play(0);
    }).catch(() => { if (!gone) fail(); });
    return () => { gone = true; scene.current?.dispose(); scene.current = null; };
  }, [spec, panels]);
  useEffect(() => () => { if (video.url) URL.revokeObjectURL(video.url); }, [video.url]);

  const s = now.s ?? stages[0];
  const record = async () => {
    const sc = scene.current;
    if (!sc) return;
    setVideo({ state: "recording" });
    const blob = await sc.record({ brand, caption: (t) => captionAt(stageAt(sc.stages, Math.min(t, sc.total - 0.001)), t) }).catch(() => null);
    if (!blob) { setVideo({ state: "idle" }); return; }
    const ext = blob.type.includes("mp4") ? "mp4" : "webm";
    const file = new File([blob], `${panels === undefined ? "my-new-roof" : "my-solar-panels"}.${ext}`, { type: blob.type });
    setVideo({ state: "done", file, url: URL.createObjectURL(blob) });
  };
  const share = async () => {
    if (!video.file) return;
    try {
      if (navigator.canShare?.({ files: [video.file] })) { await navigator.share({ files: [video.file], title: panels === undefined ? "My new roof" : "My solar panels" }); return; }
    } catch { /* cancelled, or sharing not allowed: offer the download instead */ }
    const a = document.createElement("a");
    a.href = video.url!; a.download = video.file.name; a.click();
  };

  return (
    <div className="mt-2 space-y-3">
      <div className="overflow-hidden rounded-xl border border-edge">
        <div className="relative aspect-[4/3] w-full bg-[#cfe2f1]" role="img" aria-label={`3D model of your home (${houseLine(spec)}) getting its ${panels === undefined ? "new roof" : "solar panels"}. Drag to turn it round.`}>
          <div ref={host} className="absolute inset-0" />
          {state === "loading" && <p role="status" className="absolute inset-0 grid place-items-center text-sm font-semibold text-[#0f1720]">Building your home…</p>}
          {state === "ready" && <>
            <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: "rgba(255,255,255,0.92)", color: "#0f1720" }}>{brand}</span>
            {s && <span className="pointer-events-none absolute bottom-3 left-2.5 max-w-[calc(100%-1.25rem)] rounded-full bg-[#0f1720]/80 px-3 py-1.5 text-[0.8125rem] font-semibold text-white">{captionAt(s, now.t)}</span>}
          </>}
          {state === "failed" && <p className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-[#0f1720]">Your phone or browser can&apos;t show 3D here. The steps are below.</p>}
        </div>
        <div className="h-1.5 bg-brand-tint"><div className="h-full bg-brand" style={{ width: `${Math.min(100, (now.t / total) * 100)}%` }} /></div>
      </div>
      {news && <p role={news.bad ? "alert" : "status"} className={`rounded-xl border-[1.5px] ${news.bad ? "border-bad bg-bad-tint px-3 py-2 text-sm font-semibold text-bad" : "border-good bg-good-tint px-3 py-2 text-sm font-semibold"}`}>{news.text}</p>}
      {s && <p className="min-h-[2.75rem] text-sm leading-snug">{s.text}</p>}
      {state !== "loading" && (
        <div className="flex flex-wrap gap-2">
          {state === "ready" && video.state !== "recording" && <button type="button" onClick={() => { const sc = scene.current; if (!sc) return; if (sc.playing()) { sc.pause(); setPlaying(false); } else { sc.play(); setPlaying(true); } }} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-dark">
            {playing ? <><Pause size={16} aria-hidden />Pause</> : now.t >= total ? <><RotateCcw size={16} aria-hidden />Watch again</> : <><Play size={16} aria-hidden />Play</>}
          </button>}
          {state === "ready" && canRecord && video.state === "idle" && <button type="button" onClick={record} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-edge bg-card px-3.5 text-sm font-semibold"><Video size={16} aria-hidden />Make a video</button>}
          {video.state === "recording" && <span role="status" className="inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-semibold text-mute"><span className="live-dot" aria-hidden />Recording… {Math.max(0, Math.ceil(total - now.t))}s</span>}
          {video.state === "done" && <button type="button" onClick={share} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-edge bg-card px-3.5 text-sm font-semibold">{typeof navigator !== "undefined" && "share" in navigator ? <Share2 size={16} aria-hidden /> : <Download size={16} aria-hidden />}Save or share the video</button>}
          {video.state !== "recording" && onChange && <button type="button" onClick={onChange} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-brand underline">Change my home</button>}
        </div>
      )}
      {stages.length > 0 && (
        <ol className="grid grid-cols-1 gap-x-4 gap-y-1 text-[0.8125rem] sm:grid-cols-2">
          {stages.map((x, i) => <li key={x.id} aria-current={x === s ? "step" : undefined} className={x === s ? "font-semibold text-ink" : "text-mute"}>{i + 1}. {x.title}</li>)}
        </ol>
      )}
      {panels !== undefined && <PanelNote spec={spec} panels={panels} kw={kw} brand={brand} />}
      {roofNote && <p className="text-sm"><span className="text-mute">Your roof:</span> <b className="font-semibold">{roofNote.replace(/^About/, "about")}</b></p>}
      <p className="text-xs text-mute">A model of a home like yours, not a survey. Every roof is different: {brand} checks yours at the free {panels === undefined ? "inspection" : "survey"}.</p>
    </div>
  );
}

/** Their outside walls, in metres or paced out in steps: the roof's area from those and the pitch, for a closer price. */
function Measure({ spec, setSpec, typical, panels }: { spec: HouseSpec; setSpec: (s: HouseSpec) => void; typical?: number; panels?: number }) {
  const [unit, setUnit] = useState<"m" | "steps">("m");
  const [len, setLen] = useState(spec.size ? String(spec.size.length) : "");
  const [dep, setDep] = useState(spec.size ? String(spec.size.depth) : "");
  const apply = (l: string, d: string, u: "m" | "steps") => {
    const a = wallMetres(l, u, "length"), b = wallMetres(d, u, "depth");
    setSpec({ ...spec, size: a && b ? { length: a, depth: b } : undefined });
  };
  const range = (w: "length" | "depth") => unit === "m" ? `${SIZE_LIMITS[w][0]}–${SIZE_LIMITS[w][1]} m` : `${Math.ceil(SIZE_LIMITS[w][0] / STEP_M)}–${Math.floor(SIZE_LIMITS[w][1] / STEP_M)} steps`;
  const bad = (t: string, w: "length" | "depth") => t.trim() !== "" && wallMetres(t, unit, w) === null;
  const shared = spec.form === "semi" || spec.form === "terrace";
  const box = "min-h-11 w-full rounded-xl border border-edge bg-card px-3 text-base";
  return (
    <div role="group" aria-labelledby="r3d-measure" className="rounded-xl border border-edge p-3">
      <p id="r3d-measure" className="font-semibold">{panels === undefined ? "Measure your house for a closer price" : "Measure your house to see how many panels fit"}</p>
      <p className="mt-0.5 text-[0.8125rem] text-mute">{panels !== undefined ? "Optional: without it we use a typical roof for your house type. " : typical ? `Your price uses about ${typical} m², a typical roof for your house type. ` : ""}Measure the outside walls{shared ? " of your house only, not next door's" : ""}. No tape? Pace it out: we count a step as about {STEP_M} m.</p>
      <div className="mt-2 flex gap-2" role="radiogroup" aria-label="Measured in">
        {(["m", "steps"] as const).map((u) => <button key={u} type="button" role="radio" aria-checked={unit === u} onClick={() => { setUnit(u); apply(len, dep, u); }} className={`min-h-11 rounded-full border-[1.5px] px-3.5 text-sm font-semibold ${unit === u ? "border-brand bg-brand-tint text-brand" : "border-edge bg-card text-ink"}`}>{u === "m" ? "Metres" : "Steps"}</button>)}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="r3d-len" className="mb-1 block text-[0.8125rem] font-semibold">Front wall</label>
          <input id="r3d-len" inputMode="decimal" autoComplete="off" value={len} onChange={(e) => { setLen(e.target.value); apply(e.target.value, dep, unit); }} placeholder={unit === "m" ? "e.g. 7.5" : "e.g. 10"} aria-invalid={bad(len, "length")} aria-describedby="r3d-len-h" className={`${box} ${bad(len, "length") ? "border-bad" : ""}`} />
          <p id="r3d-len-h" className={`mt-0.5 text-xs ${bad(len, "length") ? "font-semibold text-bad" : "text-mute"}`}>{bad(len, "length") ? `Between ${range("length")}` : "Along the street side"}</p>
        </div>
        <div>
          <label htmlFor="r3d-dep" className="mb-1 block text-[0.8125rem] font-semibold">Side wall</label>
          <input id="r3d-dep" inputMode="decimal" autoComplete="off" value={dep} onChange={(e) => { setDep(e.target.value); apply(len, e.target.value, unit); }} placeholder={unit === "m" ? "e.g. 8" : "e.g. 11"} aria-invalid={bad(dep, "depth")} aria-describedby="r3d-dep-h" className={`${box} ${bad(dep, "depth") ? "border-bad" : ""}`} />
          <p id="r3d-dep-h" className={`mt-0.5 text-xs ${bad(dep, "depth") ? "font-semibold text-bad" : "text-mute"}`}>{bad(dep, "depth") ? `Between ${range("depth")}` : "Front to back"}</p>
        </div>
      </div>
      {spec.size && <p role="status" className="mt-2 rounded-lg bg-brand-tint px-3 py-2 text-sm"><b>Your roof: about {roofArea(spec, spec.size)} m²</b> <span className="text-mute">({spec.size.length} × {spec.size.depth} m walls, {pitchOf(spec)} pitch, with the overhangs). {panels === undefined ? "Your price updates when you build your home." : fitLine(spec, panels)}</span></p>}
    </div>
  );
}

function PitchIcon({ deg }: { deg: number }) {
  const h = Math.tan((deg * Math.PI) / 180) * 9;
  return <svg aria-hidden viewBox="0 0 22 12" className="h-3 w-5"><path d={`M2 11 L11 ${11 - h} L20 11 Z`} fill="currentColor" /></svg>;
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return <div role="group" aria-label={label}><p className="mb-1.5 text-[0.8125rem] font-semibold text-mute">{label}</p><div className="flex flex-wrap gap-2">{children}</div></div>;
}
function RoofIcon({ hip }: { hip: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 40 28" className="h-7 w-10 flex-none text-brand">
      <rect x="6" y="14" width="28" height="12" fill="currentColor" opacity=".2" />
      <path d={hip ? "M2 15 L12 4 H28 L38 15 Z" : "M5 15 L20 2 L35 15 Z"} fill="currentColor" />
    </svg>
  );
}

/** Roofs round here, for a solar quote (we don't know theirs from the quote): kind, colour, label. */
const SOLAR_ROOFS = [["slate", "Blue-grey", "Slate"], ["tile", "Grey", "Grey tiles"], ["tile", "Terracotta", "Red tiles"]] as const;
const fitLine = (spec: HouseSpec, panels: number) => {
  const l = panelLayout(spec, panels);
  return l.fit >= panels ? `All ${panels} panels fit on the ${l.side} of it.` : l.fit ? `About ${l.fit} of your ${panels} panels fit on the ${l.side} of it.` : `The panels don't fit on the ${l.side} of a roof this size.`;
};
/** How many of their panels fit on the sunny side, in the model. */
function PanelNote({ spec, panels, kw, brand }: { spec: HouseSpec; panels: number; kw?: number; brand: string }) {
  const l = panelLayout(spec, panels);
  const sys = kw ? `${kw} kW, about ${panels} panels` : `about ${panels} panels`;
  const sized = spec.size ? "a roof this size" : "a typical roof for your house type";
  return (
    <p role="status" className="rounded-xl bg-brand-tint px-3 py-2 text-sm">
      <b className="font-semibold">Your system: {sys}.</b>{" "}
      {l.fit >= panels ? `Shown on the ${l.side} of your roof${spec.sun ? ", the side that gets the most sun" : ""}.`
        : l.fit ? `About ${l.fit} of them fit on the ${l.side} of ${sized}, so that's what's shown. ${brand} will work out the best layout at the free survey.`
        : `They don't fit on the ${l.side} of ${sized} in the model. ${brand} will look at your roof at the free survey.`}
    </p>
  );
}
