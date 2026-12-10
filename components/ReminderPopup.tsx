"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Reminder } from "@/lib/reminders";
import type { Role } from "@/lib/types";
import { isAccepted, LEGAL_EVENT, readSaved } from "@/lib/legal";
import { HARD_FLAG } from "./HardAlert";
import { SIGNING_FLAG } from "@/lib/ui-flags";

const SNOOZE = 60 * 60_000;
type Saved = { until?: number; day?: string; hidden?: string[] };

/**
 * To-do pop-up of everything waiting on this person. Shows when they open the app, every 15 minutes, and again whenever
 * the list changes (e.g. right after they approve one), so they can work through it one by one:
 * "Go" opens the item, "✓" ticks it off for today. "Done for today" ticks everything at once; "Remind me in 1 hour" snoozes.
 * Anything new still pops up. A small 🔔 chip stays bottom-right to reopen the list. Remembered on this device only.
 */
export function ReminderPopup({ items, userId, role, busyHrefs = [] }: { items: Reminder[]; userId: string; role: Role; busyHrefs?: string[] }) {
  const store = `rl-remind-${userId}`;
  const [shown, setShown] = useState<Reminder[]>([]);
  const [left, setLeft] = useState<Reminder[]>([]);
  const [ticked, setTicked] = useState(0);
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const stickyBar = /\/orders\/new/.test(path); // order builders have a sticky total bar at the bottom

  const read = (): Saved => {
    try {
      const s: Saved = JSON.parse(localStorage.getItem(store) ?? "{}");
      return s.day === new Date().toDateString() ? s : { until: s.until };
    } catch { return {}; }
  };
  const write = (s: Saved) => { try { localStorage.setItem(store, JSON.stringify({ ...s, day: new Date().toDateString() })); } catch { /* private mode */ } };
  const pending = (s: Saved) => { const h = new Set(s.hidden ?? []); return items.filter((i) => !h.has(i.key)); };

  useEffect(() => {
    const check = (force = false) => {
      if (!isAccepted(readSaved(), role)) return; // the privacy & agreement pop-up comes first; LEGAL_EVENT re-checks
      const s = read();
      const p = pending(s);
      setLeft(p);
      setShown(p);
      setTicked(0);
      // Don't re-open on every page or right after finishing one item: only when there's something new since it was
      // last shown this visit, or on the 15-minute nudge. The 🔔 chip always reopens it.
      let seen = new Set<string>();
      try { seen = new Set(JSON.parse(sessionStorage.getItem(`${store}-seen`) ?? "[]")); } catch { /* ignore */ }
      const fresh = p.some((i) => !seen.has(i.key));
      // Don't pull someone off an order/enquiry they're working on, or pile on top of a hard "running late" alert
      const busy = busyHrefs.includes(window.location.pathname) || document.body.dataset[HARD_FLAG] === "1" || document.body.dataset[SIGNING_FLAG] === "1";
      const show = p.length > 0 && !busy && !(s.until && s.until > Date.now()) && (force || fresh);
      if (show) try { sessionStorage.setItem(`${store}-seen`, JSON.stringify([...new Set([...seen, ...p.map((i) => i.key)])])); } catch { /* ignore */ }
      setOpen(show);
    };
    const first = setTimeout(() => check(), 600); // let the page settle first
    const again = setInterval(() => check(true), 15 * 60_000);
    const accepted = () => setTimeout(() => check(), 400);
    window.addEventListener(LEGAL_EVENT, accepted);
    return () => { clearTimeout(first); clearInterval(again); window.removeEventListener(LEGAL_EVENT, accepted); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- re-check only when the set of reminders changes, not on every refresh
  }, [items.map((i) => i.key).join("|"), store, role, path]);

  const tick = (key: string) => {
    const s = read();
    write({ ...s, hidden: [...new Set([...(s.hidden ?? []), key])] });
    const rest = left.filter((i) => i.key !== key);
    setLeft(rest);
    setTicked((t) => t + 1);
    if (!rest.length) setTimeout(() => setOpen(false), 900);
  };
  const allDone = () => { const s = read(); write({ ...s, hidden: [...new Set([...(s.hidden ?? []), ...items.map((i) => i.key)])] }); setLeft([]); setOpen(false); };
  const snooze = () => { write({ ...read(), until: Date.now() + SNOOZE }); setOpen(false); };
  const reopen = () => { const p = pending(read()); setLeft(p); setShown(p); setTicked(0); setOpen(p.length > 0); };

  if (!open) {
    if (!left.length) return null;
    return (
      <button type="button" onClick={reopen} className={`fixed ${stickyBar ? "bottom-24" : "bottom-4"} left-4 z-[55] inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-white shadow-lg print:hidden`}>
        🔔 {left.length} to do
      </button>
    );
  }

  const total = shown.length;
  const done = total - left.length;
  const warn = left.filter((i) => i.level === "warning").length;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-3 sm:items-center print:hidden" role="dialog" aria-modal="true" aria-labelledby="remind-title">
      <div className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col rounded-2xl bg-card p-4 shadow-2xl ring-1 ring-edge">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-2xl" aria-hidden>🔔</span>
          <h2 id="remind-title" className="text-lg font-bold">Waiting on you ({left.length})</h2>
          {warn > 0 && <span className="rounded-full bg-bad-tint px-2 py-0.5 text-xs font-semibold text-bad">{warn} urgent</span>}
          <button type="button" onClick={() => setOpen(false)} className="ml-auto grid size-10 place-items-center rounded-lg text-mute hover:bg-slate-100" aria-label="Close">✕</button>
        </div>
        <div className="mt-2">
          <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-2 rounded-full bg-brand transition-all" style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></div>
          <p className="mt-1 text-xs text-mute">{left.length ? `${done} of ${total} done — open each one with Go, then tick it ✓ when it's sorted` : "All done — nice work 🎉"}</p>
        </div>
        <ul className="mt-3 min-h-0 flex-1 space-y-2 overflow-auto sm:max-h-[55vh]">
          {shown.map((i) => {
            const isDone = !left.some((x) => x.key === i.key);
            return (
              <li key={i.key} className={`flex items-start gap-2 rounded-xl border p-3 text-sm transition ${isDone ? "border-edge opacity-50" : i.level === "warning" ? "border-red-200 bg-bad-tint/50" : "border-edge"}`}>
                <span className={`min-w-0 flex-1 ${isDone ? "line-through" : ""}`}>{i.text}</span>
                {isDone ? <span className="inline-flex min-h-10 shrink-0 items-center px-2 font-semibold text-good">✓ Done</span> : (
                  <>
                    <Link href={i.href} onClick={() => setOpen(false)} className="inline-flex min-h-10 shrink-0 items-center rounded-lg bg-brand px-3 font-semibold text-white">Go</Link>
                    <button type="button" onClick={() => tick(i.key)} aria-label={`Mark done: ${i.text}`} title="Mark this one done for today" className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg border border-edge font-bold text-good">✓</button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        {ticked > 0 && left.length > 0 && <p className="mt-1 text-xs text-mute">Ticked items come back tomorrow if they still need doing.</p>}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button className="min-h-11 rounded-lg border border-edge font-semibold" onClick={snooze}>Remind me in 1 hour</button>
          <button className="min-h-11 rounded-lg border border-edge font-semibold" onClick={allDone}>Done for today (all)</button>
        </div>
      </div>
    </div>
  );
}
