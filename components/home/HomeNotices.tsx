"use client";
// Homeowner pop-ups so they can see things moving: roofer accepted, materials ordered / on the way / delivered, crew on
// the way / arrived, job finished. Each shows once on this device (OK or View), with a soft chime and, if allowed, a
// phone/desktop notification when the page is in the background. New ones arrive without a reload.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { HomeEvent } from "@/lib/biz/hometrack";
import { clock } from "@/lib/format";
import { useRefreshOnChange } from "@/components/useRefreshOnChange";

const FIRST_VISIT_WINDOW = 2 * 86_400_000; // on a device's first visit, only the last 2 days pop up
const ago = (t: number, now: number) => { const m = Math.round((now - t) / 60_000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };

export function HomeNotices({ events, homeownerId }: { events: HomeEvent[]; homeownerId: string }) {
  const store = `rl-home-seen-${homeownerId}`;
  const [show, setShow] = useState<HomeEvent[]>([]);
  const [now, setNow] = useState(0);
  const [perm, setPerm] = useState("unsupported");
  const audio = useRef<AudioContext | null>(null);
  const pinged = useRef(new Set<string>());
  useRefreshOnChange(20_000);

  const seen = (): Set<string> | null => { try { const v = localStorage.getItem(store); return v ? new Set(JSON.parse(v)) : null; } catch { return new Set(); } };
  const save = (keys: Set<string>) => { try { localStorage.setItem(store, JSON.stringify([...keys].slice(-300))); } catch { /* private mode */ } };

  useEffect(() => {
    const unlock = () => { try { audio.current ??= new AudioContext(); void audio.current.resume(); } catch { /* no audio */ } };
    window.addEventListener("pointerdown", unlock, { once: true });
    if ("Notification" in window) setPerm(Notification.permission); // eslint-disable-line react-hooks/set-state-in-effect -- browser-only value
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  const evKey = events.map((e) => `${e.key}@${e.at}`).join("|");
  useEffect(() => {
    const check = () => {
      const t = clock();
      setNow(t);
      let s = seen();
      if (!s) { s = new Set(events.filter((e) => e.at < t - FIRST_VISIT_WINDOW).map((e) => e.key)); save(s); } // first visit: no flood of old news
      const fresh = events.filter((e) => e.at <= t && !(e.until && t > e.until) && !s.has(e.key)).reverse(); // newest first; future ones (crew leaving later) wait
      setShow(fresh);
      const ring = fresh.filter((e) => !pinged.current.has(e.key));
      if (!ring.length) return;
      ring.forEach((e) => pinged.current.add(e.key));
      const ctx = audio.current;
      if (ctx && ctx.state === "running") [0, 0.18].forEach((d, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = i ? 784 : 523; g.gain.setValueAtTime(0.08, ctx.currentTime + d); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + d + 0.35); o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.36); });
      if (document.visibilityState === "hidden" && "Notification" in window && Notification.permission === "granted")
        for (const e of ring.slice(0, 3)) try { new Notification(`D&G Roof Network — ${e.title}`, { body: e.text, tag: e.key }); } catch { /* not allowed */ }
    };
    check();
    const i = setInterval(check, 15_000);
    return () => clearInterval(i);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run when the events change
  }, [evKey, store]);

  const dismiss = (keys: string[]) => { const s = seen() ?? new Set<string>(); keys.forEach((k) => s.add(k)); save(s); setShow((l) => l.filter((e) => !keys.includes(e.key))); };
  if (!show.length) return null;
  const top = show.slice(0, 3);
  return (
    <div className="fixed inset-x-3 bottom-3 z-[60] flex flex-col items-stretch gap-2 sm:inset-x-auto sm:right-4 sm:w-96 print:hidden" role="region" aria-label="Updates on your roof" aria-live="polite">
      {top.map((e, i) => (
        <div key={e.key} className={`rise surface flex gap-3 p-3.5 shadow-2xl ring-2 ring-brand/40 ${i > 0 ? "max-sm:hidden" : ""}`} style={{ "--i": i } as React.CSSProperties}>
          <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-tint text-2xl">{e.icon}</span>
          <div className="min-w-0 flex-1">
            <p className="flex items-baseline gap-2"><b className="min-w-0 flex-1 leading-tight">{e.title}</b><span className="shrink-0 text-xs text-mute">{ago(e.at, now)}</span></p>
            <p className="mt-0.5 text-sm text-mute">{e.text}</p>
            <div className="mt-2 flex gap-2">
              <Link href={e.href} onClick={() => dismiss([e.key])} className="inline-flex min-h-10 items-center rounded-lg bg-brand px-3 text-sm font-semibold text-white">View</Link>
              <button type="button" onClick={() => dismiss([e.key])} className="inline-flex min-h-10 items-center rounded-lg border border-edge px-3 text-sm font-semibold">OK</button>
            </div>
          </div>
        </div>
      ))}
      {(show.length > 1 || perm === "default") && (
        <div className={`surface flex flex-wrap items-center gap-2 p-2 text-sm shadow-xl ${show.length <= 3 && perm !== "default" ? "sm:hidden" : ""}`}>
          {show.length > 1 && <span className="px-1 text-mute sm:hidden">+{show.length - 1} more</span>}
          {show.length > 1 && <button type="button" onClick={() => dismiss(show.map((e) => e.key))} className="inline-flex min-h-10 items-center rounded-lg border border-edge px-3 font-semibold">Clear all ({show.length})</button>}
          {perm === "default" && <button type="button" onClick={async () => setPerm(await Notification.requestPermission())} className="inline-flex min-h-10 items-center rounded-lg px-2 font-semibold text-brand">🔔 Notify me on this device</button>}
        </div>
      )}
    </div>
  );
}
