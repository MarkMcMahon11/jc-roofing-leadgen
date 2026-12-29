"use client";
// "See your new roof go on": the customer builds a 3D model of a home like theirs in a few taps (a photo matches the
// wall colour), then watches the whole re-roof as a 10-second timelapse: scaffold up, strip, timbers, membrane,
// battens, slates or tiles course by course, ridge and lead, scaffold down. They can turn it round, replay it and save
// it as a video. The 3D library loads only when they open it.
import { useEffect, useRef, useState } from "react";
import { Box, ChevronRight, Download, Pause, Play, RotateCcw, Share2, Video } from "lucide-react";
import { FORMS, ROOFS, WALLS, captionAt, guessSpec, houseLine, stageAt, wallFromPixels, type HouseSpec, type Stage, type Wall } from "@/lib/roof3d";
import { saveHouse } from "@/lib/biz/roof3d-actions";
import type { RoofScene } from "./scene";

type Props = {
  brand: string; // the roofer's short name, shown on the model and the video
  roofLabel: string; // e.g. "Natural slate, blue-grey"
  kind: "slate" | "tile";
  colour: string;
  propertyType?: string;
  photo?: string; // a photo they already sent with their enquiry (same site), to match the walls
  token?: string; // their enquiry: the home they build is kept with it for the roofer
  saved?: HouseSpec;
  startOpen?: boolean;
};

export function RoofBuilder(p: Props) {
  const [open, setOpen] = useState(!!p.startOpen);
  const [view, setView] = useState(!!p.saved);
  const [spec, setSpec] = useState<HouseSpec>(() => ({ ...(p.saved ?? guessSpec(p)), kind: p.kind, colour: p.colour }));
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-3 rounded-2xl border border-edge bg-card px-3.5 py-3 text-left hover:border-brand/60">
        <span aria-hidden className="grid size-11 flex-none place-items-center rounded-xl bg-brand-tint text-brand"><Box size={22} /></span>
        <span className="min-w-0 flex-1"><span className="block font-semibold leading-snug">See your new roof go on</span><span className="block text-[0.8125rem] text-mute">Build your home in 3D and watch the whole job in 10 seconds.</span></span>
        <ChevronRight size={18} aria-hidden className="flex-none text-mute" />
      </button>
    );
  }
  return (
    <section aria-labelledby="r3d-h" className="rounded-2xl border border-edge bg-card p-3.5">
      <h3 id="r3d-h" className="font-semibold">See your new roof go on</h3>
      {view ? <Viewer spec={spec} brand={p.brand} onChange={() => setView(false)} />
        : <Setup spec={spec} setSpec={setSpec} photo={p.photo} roofLabel={p.roofLabel} brand={p.brand} onBuild={(s) => { setSpec(s); setView(true); if (p.token) void saveHouse(p.token, s).catch(() => {}); }} />}
    </section>
  );
}

function Setup({ spec, setSpec, photo, roofLabel, brand, onBuild }: { spec: HouseSpec; setSpec: (s: HouseSpec) => void; photo?: string; roofLabel: string; brand: string; onBuild: (s: HouseSpec) => void }) {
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
      <p className="text-[0.8125rem] text-mute">A few taps and we&apos;ll build a model of a home like yours, then show {brand} putting your new roof on, step by step.</p>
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
      <Group label="Chimney">{[true, false].map((c) => <button key={String(c)} type="button" aria-pressed={spec.chimney === c} className={chip(spec.chimney === c)} onClick={() => set({ chimney: c })}>{c ? "Yes" : "No"}</button>)}</Group>
      <Group label="Walls">
        {WALLS.map(([v, l, hex]) => (
          <button key={v} type="button" aria-pressed={spec.wall === v} onClick={() => set({ wall: v as Wall, wallFromPhoto: false })} className={`flex min-h-11 items-center gap-2 rounded-full border-[1.5px] py-1 pl-1.5 pr-3 text-[0.8125rem] font-semibold ${spec.wall === v ? "border-brand bg-brand-tint text-brand" : "border-edge bg-card text-ink"}`}>
            <span aria-hidden className="size-6 rounded-full border border-black/15" style={{ background: hex }} />{l}
          </button>
        ))}
      </Group>
      <p className="text-sm"><span className="text-mute">New roof:</span> <b>{roofLabel}</b> <span className="text-mute">(from your quote)</span></p>
      <button type="button" onClick={() => onBuild(spec)} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-base font-semibold text-white hover:bg-brand-dark"><Play size={18} aria-hidden />Build my home in 3D</button>
    </div>
  );
}

function Viewer({ spec, brand, onChange }: { spec: HouseSpec; brand: string; onChange: () => void }) {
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
    import("./scene").then(({ createRoofScene }) => {
      if (gone || !host.current) return;
      let sc: RoofScene;
      try { sc = createRoofScene(host.current, spec, { reduced }); } catch { setState("failed"); return; }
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
    }).catch(() => { if (!gone) setState("failed"); });
    return () => { gone = true; scene.current?.dispose(); scene.current = null; };
  }, [spec]);
  useEffect(() => () => { if (video.url) URL.revokeObjectURL(video.url); }, [video.url]);

  const s = now.s ?? stages[0];
  const record = async () => {
    const sc = scene.current;
    if (!sc) return;
    setVideo({ state: "recording" });
    const blob = await sc.record({ brand, caption: (t) => captionAt(stageAt(sc.stages, Math.min(t, sc.total - 0.001)), t) }).catch(() => null);
    if (!blob) { setVideo({ state: "idle" }); return; }
    const ext = blob.type.includes("mp4") ? "mp4" : "webm";
    const file = new File([blob], `my-new-roof.${ext}`, { type: blob.type });
    setVideo({ state: "done", file, url: URL.createObjectURL(blob) });
  };
  const share = async () => {
    if (!video.file) return;
    try {
      if (navigator.canShare?.({ files: [video.file] })) { await navigator.share({ files: [video.file], title: "My new roof" }); return; }
    } catch { /* cancelled, or sharing not allowed: offer the download instead */ }
    const a = document.createElement("a");
    a.href = video.url!; a.download = video.file.name; a.click();
  };

  return (
    <div className="mt-2 space-y-3">
      <div className="overflow-hidden rounded-xl border border-edge">
        <div className="relative aspect-[4/3] w-full bg-[#cfe2f1]" role="img" aria-label={`3D model of your home (${houseLine(spec)}) getting its new roof. Drag to turn it round.`}>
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
      {s && <p className="min-h-[2.75rem] text-sm leading-snug">{s.text}</p>}
      {state === "ready" && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { const sc = scene.current; if (!sc) return; if (sc.playing()) { sc.pause(); setPlaying(false); } else { sc.play(); setPlaying(true); } }} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-dark">
            {playing ? <><Pause size={16} aria-hidden />Pause</> : now.t >= total ? <><RotateCcw size={16} aria-hidden />Watch again</> : <><Play size={16} aria-hidden />Play</>}
          </button>
          {canRecord && video.state === "idle" && <button type="button" onClick={record} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-edge bg-card px-3.5 text-sm font-semibold"><Video size={16} aria-hidden />Make a video</button>}
          {video.state === "recording" && <span role="status" className="inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-semibold text-mute"><span className="live-dot" aria-hidden />Recording… {Math.max(0, Math.ceil(total - now.t))}s</span>}
          {video.state === "done" && <button type="button" onClick={share} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-edge bg-card px-3.5 text-sm font-semibold">{typeof navigator !== "undefined" && "share" in navigator ? <Share2 size={16} aria-hidden /> : <Download size={16} aria-hidden />}Save or share the video</button>}
          <button type="button" onClick={onChange} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-brand underline">Change my home</button>
        </div>
      )}
      {stages.length > 0 && (
        <ol className="grid grid-cols-1 gap-x-4 gap-y-1 text-[0.8125rem] sm:grid-cols-2">
          {stages.map((x, i) => <li key={x.id} aria-current={x === s ? "step" : undefined} className={x === s ? "font-semibold text-ink" : "text-mute"}>{i + 1}. {x.title}</li>)}
        </ol>
      )}
      <p className="text-xs text-mute">A model of a home like yours, not a survey. Every roof is different: {brand} checks yours at the free inspection.</p>
    </div>
  );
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
