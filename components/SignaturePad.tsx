"use client";
// A box to sign in with a finger, stylus or mouse — or type your name instead (for keyboard users, or no steady hand).
// Reports a white-background PNG (base64, no "data:" prefix), or null until there's a real signature.
import { useEffect, useId, useRef, useState } from "react";

type Pt = [number, number]; // 0..1 across / down the box
const OUT_W = 720;
const OUT_H = 300; // same 12:5 shape as the box on screen
const INK = "#111827";
const MIN_INK = 40; // px of pen travel before it counts as a signature (not a stray tap)
const SCRIPT = `italic 600 74px "Segoe Script", "Snell Roundhand", "Brush Script MT", "Apple Chancery", cursive`;

function drawStrokes(ctx: CanvasRenderingContext2D, strokes: Pt[][], w: number, h: number) {
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(2, w * 0.0065);
  for (const s of strokes) {
    if (s.length === 1) { ctx.beginPath(); ctx.arc(s[0][0] * w, s[0][1] * h, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill(); continue; }
    ctx.beginPath();
    ctx.moveTo(s[0][0] * w, s[0][1] * h);
    for (let i = 1; i < s.length - 1; i++) {
      const mx = ((s[i][0] + s[i + 1][0]) / 2) * w, my = ((s[i][1] + s[i + 1][1]) / 2) * h;
      ctx.quadraticCurveTo(s[i][0] * w, s[i][1] * h, mx, my);
    }
    const last = s[s.length - 1];
    ctx.lineTo(last[0] * w, last[1] * h);
    ctx.stroke();
  }
}

function exportPng(paint: (ctx: CanvasRenderingContext2D) => void): string {
  const c = document.createElement("canvas");
  c.width = OUT_W;
  c.height = OUT_H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, OUT_W, OUT_H);
  paint(ctx);
  return c.toDataURL("image/png").split(",")[1] ?? "";
}

export function SignaturePad({ onChange, signer }: { onChange: (png: string | null) => void; signer?: string }) {
  const id = useId();
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Pt[][]>([]);
  const ink = useRef(0);
  const drawing = useRef(false);
  const [has, setHas] = useState(false);
  const [typed, setTyped] = useState<string | null>(null); // null = drawing mode

  // Keep the drawing sharp and in place when the box changes size (phone turned round, sheet resized)
  const redraw = () => {
    const c = canvas.current;
    if (!c) return;
    const w = c.clientWidth, h = c.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    drawStrokes(ctx, strokes.current, w, h);
  };
  useEffect(() => {
    if (typed !== null) return;
    redraw();
    const ro = new ResizeObserver(redraw);
    if (canvas.current) ro.observe(canvas.current);
    return () => ro.disconnect();
  }, [typed]);

  const at = (e: React.PointerEvent<HTMLCanvasElement>): Pt => {
    const r = e.currentTarget.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  const emit = () => {
    const ok = ink.current >= MIN_INK;
    setHas(strokes.current.length > 0);
    onChange(ok ? exportPng((ctx) => drawStrokes(ctx, strokes.current, OUT_W, OUT_H)) : null);
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    strokes.current.push([at(e)]);
    redraw();
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const s = strokes.current[strokes.current.length - 1];
    const p = at(e), q = s[s.length - 1];
    const r = e.currentTarget.getBoundingClientRect();
    const d = Math.hypot((p[0] - q[0]) * r.width, (p[1] - q[1]) * r.height);
    if (d < 1.5) return;
    ink.current += d;
    s.push(p);
    const ctx = e.currentTarget.getContext("2d")!;
    ctx.strokeStyle = INK;
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(2, r.width * 0.0065);
    ctx.beginPath();
    ctx.moveTo(q[0] * r.width, q[1] * r.height);
    ctx.lineTo(p[0] * r.width, p[1] * r.height);
    ctx.stroke();
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    redraw(); // smooth the stroke just drawn
    emit();
  };
  const clear = () => {
    strokes.current = [];
    ink.current = 0;
    redraw();
    setHas(false);
    onChange(null);
  };
  const typeIt = (v: string) => {
    setTyped(v);
    const name = v.trim();
    onChange(name.length >= 2 ? exportPng((ctx) => {
      ctx.fillStyle = INK;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      let size = 74;
      ctx.font = SCRIPT;
      while (ctx.measureText(name).width > OUT_W - 60 && size > 28) { size -= 4; ctx.font = SCRIPT.replace("74px", `${size}px`); }
      ctx.fillText(name, OUT_W / 2, OUT_H * 0.66);
    }) : null);
  };

  return (
    <div>
      {typed === null ? (
        <>
          <div className="relative overflow-hidden rounded-xl ring-2 ring-slate-300" style={{ background: "#fff" }}>
            <canvas
              ref={canvas}
              aria-label={`Signature box${signer ? ` for ${signer}` : ""} — sign with a finger, stylus or the mouse`}
              aria-describedby={`${id}-hint`}
              className="block aspect-[12/5] w-full cursor-crosshair"
              style={{ touchAction: "none" }}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onLostPointerCapture={up}
            />
            {/* the signing line, like on paper (not part of the saved signature) */}
            <div aria-hidden className="pointer-events-none absolute inset-x-6 bottom-[22%] flex items-end gap-2 border-b-2 border-dashed" style={{ borderColor: "#cbd5e1" }}>
              <span className="-mb-1 text-xl font-bold" style={{ color: "#94a3b8" }}>✕</span>
            </div>
            {!has && <span aria-hidden className="pointer-events-none absolute inset-x-0 top-3 text-center text-sm font-medium" style={{ color: "#94a3b8" }}>Sign here</span>}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4">
            <p id={`${id}-hint`} className="text-xs text-mute">Sign with a finger.</p>
            <button type="button" onClick={clear} disabled={!has} className="inline-flex min-h-10 items-center text-sm font-semibold text-brand disabled:opacity-40">Clear</button>
            <button type="button" onClick={() => { strokes.current = []; ink.current = 0; setHas(false); typeIt(signer ?? ""); }} className="ml-auto inline-flex min-h-10 items-center text-sm font-semibold text-brand">Type it instead</button>
          </div>
        </>
      ) : (
        <>
          <label className="block text-sm font-medium" htmlFor={`${id}-typed`}>Type your full name to sign</label>
          <input id={`${id}-typed`} value={typed} onChange={(e) => typeIt(e.target.value)} maxLength={60} autoComplete="off" className="mt-1 min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base text-ink" />
          <div aria-hidden className="mt-2 grid aspect-[12/5] w-full place-items-center overflow-hidden rounded-xl px-4 ring-2 ring-slate-300" style={{ background: "#fff", color: INK, font: SCRIPT.replace("74px", "clamp(28px, 9vw, 54px)") }}>{typed.trim() || " "}</div>
          <button type="button" onClick={() => { setTyped(null); onChange(null); }} className="mt-1 inline-flex min-h-10 items-center text-sm font-semibold text-brand">Draw it instead</button>
        </>
      )}
    </div>
  );
}
