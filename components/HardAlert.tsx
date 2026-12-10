"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Task } from "@/lib/urgent";
import type { Role } from "@/lib/types";
import { isAccepted, LEGAL_EVENT, readSaved } from "@/lib/legal";
import { clock } from "@/lib/format";
import { liveMute, muteEnd } from "@/lib/hard-mute";
import { SIGNING_FLAG } from "@/lib/ui-flags";
import { useRefreshOnChange } from "./useRefreshOnChange";

const SNOOZE = 10 * 60_000;
const MAX_SNOOZES = 3;
const GRACE = 5 * 60_000;
export const HARD_FLAG = "rlHardAlert";
const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const DAYTIME = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const UKDAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });
/** "14:32" today, "Fri 16 Oct, 15:54" on an earlier day. */
const lateSince = (t: number) => (UKDAY.format(t) === UKDAY.format(clock()) ? TIME.format(t) : DAYTIME.format(t));
type Saved = { day?: string; snooze?: Record<string, number>; count?: Record<string, number> };

/**
 * Hard reminder: the moment an order or enquiry runs late, a red alert covers the screen until someone acts.
 * It can't be clicked away — only "Go to it now", "Snooze 10 min" (3 times a day per item, then only Go), or
 * "Mute" for an hour / the rest of today on this device. While muted: no pop-up, beeps, title flashing or desktop
 * notifications, and a small "🔕 muted" chip stays bottom-right to turn it back on. It comes back by itself when the mute ends.
 * It checks every 30 s, picks up new data when it changes, beeps, flashes the tab title and (if allowed) shows a
 * desktop notification when the app is in the background. Items you're already working on (this page) don't fire, and
 * opening a task gives you 5 minutes on it before the rest come back.
 */
export function HardAlert({ tasks, userId, role }: { tasks: Task[]; userId: string; role: Role }) {
  const store = `rl-hard-${userId}`;
  const muteStore = `rl-hard-mute-${userId}`;
  const path = usePathname();
  const router = useRouter();
  const [late, setLate] = useState<Task[]>([]);
  const [muted, setMuted] = useState(0); // when the mute ends; 0 = not muted
  const [recheck, setRecheck] = useState(0);
  const [perm, setPerm] = useState<string>("unsupported");
  const audio = useRef<AudioContext | null>(null);
  const notified = useRef(new Set<string>());

  const read = (): Saved => {
    try { const s: Saved = JSON.parse(localStorage.getItem(store) ?? "{}"); return s.day === UKDAY.format(clock()) ? s : {}; } catch { return {}; }
  };
  const write = (s: Saved) => { try { localStorage.setItem(store, JSON.stringify({ ...s, day: UKDAY.format(clock()) })); } catch { /* private mode */ } };
  const readMute = () => { try { return liveMute(localStorage.getItem(muteStore), clock()); } catch { return 0; } };

  // Sound needs one tap/click on the page first (browser rule) — unlock it on the first one
  useEffect(() => {
    const unlock = () => { try { audio.current ??= new AudioContext(); void audio.current.resume(); } catch { /* no audio */ } };
    window.addEventListener("pointerdown", unlock, { once: true });
    if ("Notification" in window) setPerm(Notification.permission); // eslint-disable-line react-hooks/set-state-in-effect -- browser-only value
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  // New orders / enquiries appear without a reload: re-render only when the data has changed
  useRefreshOnChange(30_000);

  // Working on one: opening a task page gives you 5 minutes on it before the other late items cover the screen again
  const onTask = tasks.some((t) => t.href === path);
  const graceUntil = useRef(0);
  useEffect(() => { if (onTask) graceUntil.current = clock() + GRACE; }, [onTask, path]);

  const taskKey = tasks.map((t) => `${t.key}@${t.dueAt}`).join("|");
  useEffect(() => {
    const check = () => {
      if (document.body.dataset[SIGNING_FLAG] === "1") return; // someone's signing for something: don't cover the form
      const m = readMute();
      setMuted(m);
      if (m || !isAccepted(readSaved(), role)) return setLate([]);
      const s = read();
      const now = Date.now();
      if (now < graceUntil.current) return setLate([]);
      setLate(tasks.filter((t) => t.dueAt != null && t.dueAt <= now && t.href !== path && !((s.snooze?.[t.key] ?? 0) > now)));
    };
    check();
    const i = setInterval(check, 30_000);
    window.addEventListener(LEGAL_EVENT, check);
    return () => { clearInterval(i); window.removeEventListener(LEGAL_EVENT, check); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run when the tasks or page change
  }, [taskKey, path, role, store, recheck]);

  // While it's up: beep, flash the tab title, background notification; tell the to-do pop-up to stay out of the way
  const lateKey = late.map((t) => t.key).join("|");
  useEffect(() => {
    if (!late.length) { delete document.body.dataset[HARD_FLAG]; return; }
    document.body.dataset[HARD_FLAG] = "1";
    const beep = () => {
      const ctx = audio.current;
      if (!ctx || ctx.state !== "running") return;
      [0, 0.25].forEach((d, k) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = k ? 660 : 880; o.type = "square"; g.gain.value = 0.06;
        o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.18);
      });
    };
    beep();
    const title = document.title;
    let on = false;
    const flash = setInterval(() => { on = !on; document.title = on ? `⚠ ${late.length} late — act now` : title; }, 1000);
    const again = setInterval(beep, 20_000);
    if (document.visibilityState === "hidden" && "Notification" in window && Notification.permission === "granted") {
      for (const t of late) if (!notified.current.has(t.key)) { notified.current.add(t.key); try { new Notification("D&G Roof Network — running late", { body: t.late, tag: t.key }); } catch { /* not allowed here */ } }
    }
    return () => { clearInterval(flash); clearInterval(again); document.title = title; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the set of late items changes
  }, [lateKey]);

  const stickyBar = /\/orders\/new/.test(path); // order builders have a sticky total bar at the bottom
  const unmute = () => { try { localStorage.removeItem(muteStore); } catch { /* private mode */ } setMuted(0); setRecheck((n) => n + 1); };
  if (!late.length) {
    if (!muted) return null;
    const until = TIME.format(muted);
    return (
      <div role="status" className={`fixed ${stickyBar ? "bottom-24" : "bottom-4"} right-4 z-[55] flex max-w-[calc(100vw-2rem)] items-center gap-1 rounded-full py-1 pl-4 pr-1 text-sm font-semibold shadow-lg print:hidden`} style={{ background: "#1f2937", color: "#fff" }}>
        <span>🔕 Late alerts muted {until === "00:00" ? "for today" : `till ${until}`}</span>
        <button type="button" onClick={unmute} className="inline-flex min-h-10 items-center rounded-full px-3 underline hover:bg-white/10">Turn on</button>
      </div>
    );
  }
  const s = read();
  const mute = (kind: "hour" | "today") => { const until = muteEnd(kind, clock()); try { localStorage.setItem(muteStore, String(until)); } catch { /* private mode */ } setMuted(until); setLate([]); };
  const snooze = (keys: string[]) => {
    const now = clock();
    const next = { ...s, snooze: { ...s.snooze }, count: { ...s.count } };
    for (const k of keys) { next.snooze[k] = now + SNOOZE; next.count[k] = (next.count[k] ?? 0) + 1; }
    write(next);
    setLate((l) => l.filter((t) => !keys.includes(t.key)));
  };
  // Going to it hides it for 10 min without using up a snooze
  const go = (t: Task) => { const n = { ...s, snooze: { ...s.snooze, [t.key]: clock() + SNOOZE } }; write(n); setLate((l) => l.filter((x) => x.key !== t.key)); router.push(t.href); };
  const canSnooze = (t: Task) => (s.count?.[t.key] ?? 0) < MAX_SNOOZES;
  const snoozable = late.filter(canSnooze);

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center p-3 sm:items-center print:hidden" style={{ background: "rgba(69,10,10,0.72)" }} role="alertdialog" aria-modal="true" aria-labelledby="hard-title" aria-describedby="hard-desc">
      <div className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl shadow-2xl ring-4" style={{ background: "#fff", color: "#111827", ["--tw-ring-color" as string]: "#dc2626" }}>
        <div className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: "#dc2626" }}>
          <span className="grid size-10 shrink-0 animate-pulse place-items-center rounded-full bg-white/20 text-2xl" aria-hidden>⏰</span>
          <div>
            <h2 id="hard-title" className="text-lg font-extrabold leading-tight">Running late — {late.length} need{late.length === 1 ? "s" : ""} you now</h2>
            <p id="hard-desc" className="text-sm text-white/90">Someone is waiting on these. Open each one and get it moving.</p>
          </div>
        </div>
        <ul className="min-h-0 flex-1 space-y-2 overflow-auto p-3">
          {late.map((t) => (
            <li key={t.key} className="rounded-xl border-2 p-3 text-sm" style={{ borderColor: "#fecaca", background: "#fef2f2" }}>
              <p className="font-semibold" style={{ color: "#7f1d1d" }}>{t.late}</p>
              <p className="mt-0.5 text-xs" style={{ color: "#374151" }}>Late since {lateSince(t.dueAt!)} · next: {t.next}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => go(t)} className="inline-flex min-h-11 flex-[1_1_9rem] items-center justify-center rounded-lg px-4 font-bold text-white" style={{ background: "#dc2626" }}>Go to it now →</button>
                {canSnooze(t) ? (
                  <button type="button" onClick={() => snooze([t.key])} className="inline-flex min-h-11 flex-[1_1_9rem] items-center justify-center whitespace-nowrap rounded-lg border px-3 text-sm font-semibold" style={{ borderColor: "#d1d5db", color: "#111827" }}>Snooze 10 min <span className="ml-1 text-xs font-normal">· {MAX_SNOOZES - (s.count?.[t.key] ?? 0)} left</span></button>
                ) : <span className="inline-flex min-h-11 items-center text-xs font-semibold" style={{ color: "#7f1d1d" }}>No more snoozes today</span>}
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-2 border-t px-3 py-3" style={{ borderColor: "#e5e7eb" }}>
          <div role="group" aria-labelledby="hard-mute" className="flex flex-wrap items-center gap-2">
            <span id="hard-mute" className="text-sm font-semibold" style={{ color: "#374151" }}>🔕 Mute alerts:</span>
            <button type="button" onClick={() => mute("hour")} className="inline-flex min-h-11 items-center rounded-lg border px-3 text-sm font-semibold" style={{ borderColor: "#d1d5db", color: "#111827" }}>1 hour</button>
            <button type="button" onClick={() => mute("today")} className="inline-flex min-h-11 items-center rounded-lg border px-3 text-sm font-semibold" style={{ borderColor: "#d1d5db", color: "#111827" }}>Rest of today</button>
          </div>
          {snoozable.length > 1 && <button type="button" onClick={() => snooze(snoozable.map((t) => t.key))} className="ml-auto inline-flex min-h-11 items-center rounded-lg border px-3 text-sm font-semibold" style={{ borderColor: "#d1d5db", color: "#111827" }}>Snooze all 10 min</button>}
          {perm === "default" && <button type="button" onClick={async () => setPerm(await Notification.requestPermission())} className="inline-flex min-h-11 items-center rounded-lg border px-3 text-sm font-semibold" style={{ borderColor: "#d1d5db", color: "#111827" }}>🔔 Alert me even when the app is in the background</button>}
        </div>
      </div>
    </div>
  );
}
