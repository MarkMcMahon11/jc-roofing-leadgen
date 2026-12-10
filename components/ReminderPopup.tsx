"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Reminder } from "@/lib/reminders";
import type { Role } from "@/lib/types";
import { isAccepted, LEGAL_EVENT, readSaved } from "@/lib/legal";
import { tickReminder } from "@/lib/biz/reminder-actions";
import { HARD_FLAG } from "./HardAlert";
import { SIGNING_FLAG } from "@/lib/ui-flags";
import { useRefreshOnChange } from "./useRefreshOnChange";

const SNOOZE = 60 * 60_000;
const FADE = 1400; // how long a finished item shows "✓ Done" before it leaves the list
type Saved = { until?: number; day?: string; hidden?: string[] };
type Row = Reminder & { gone?: boolean };

/**
 * To-do pop-up of everything waiting on this person. Shows when they open the app, every 15 minutes, and whenever
 * something new comes in. The list is worked out from live data, so a task that gets done — by anyone — drops off
 * everyone's list by itself (checked every 10 s while it's open). "Go" opens the item; "✓" ticks it off for the whole
 * company for today. "Remind me in 1 hour" and "Hide all for today" are just for this person on this device.
 * A small 🔔 chip stays bottom-left to reopen the list.
 */
export function ReminderPopup({ items, userId, role, busyHrefs = [] }: { items: Reminder[]; userId: string; role: Role; busyHrefs?: string[] }) {
  const store = `rl-remind-${userId}`;
  const [rows, setRows] = useState<Row[]>([]);
  const [done, setDone] = useState(0); // dropped off since the list was opened (for the progress bar)
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();
  const rowsRef = useRef<Row[]>([]);
  const openRef = useRef(false);
  const path = usePathname();
  const stickyBar = /\/orders\/new/.test(path); // order builders have a sticky total bar at the bottom
  useRefreshOnChange(10_000, open); // while it's open, pick up tasks finished on other phones quickly

  const put = (next: Row[]) => { rowsRef.current = next; setRows(next); };
  const show = (on: boolean) => { openRef.current = on; setOpen(on); };
  const read = (): Saved => {
    try {
      const s: Saved = JSON.parse(localStorage.getItem(store) ?? "{}");
      return s.day === new Date().toDateString() ? s : { until: s.until };
    } catch { return {}; }
  };
  const write = (s: Saved) => { try { localStorage.setItem(store, JSON.stringify({ ...s, day: new Date().toDateString() })); } catch { /* private mode */ } };
  const pending = (s: Saved) => { const h = new Set(s.hidden ?? []); return items.filter((i) => !h.has(i.key)); };
  const markSeen = (p: Reminder[]) => {
    try {
      const seen: string[] = JSON.parse(sessionStorage.getItem(`${store}-seen`) ?? "[]");
      sessionStorage.setItem(`${store}-seen`, JSON.stringify([...new Set([...seen, ...p.map((i) => i.key)])]));
    } catch { /* ignore */ }
  };

  /** Show these as "✓ Done" for a moment, then take them off the list (and close it once nothing's left). */
  const finish = (keys: string[]) => {
    if (!keys.length) return;
    put(rowsRef.current.map((r) => (keys.includes(r.key) ? { ...r, gone: true } : r)));
    setDone((d) => d + keys.length);
    setTimeout(() => {
      put(rowsRef.current.filter((r) => !(r.gone && keys.includes(r.key))));
      if (openRef.current && !rowsRef.current.some((r) => !r.gone)) show(false);
    }, FADE);
  };

  useEffect(() => {
    const check = (force = false) => {
      if (!isAccepted(readSaved(), role)) return; // the privacy & agreement pop-up comes first; LEGAL_EVENT re-checks
      const s = read();
      const p = pending(s);
      if (openRef.current) {
        // Open while the list changed: finished ones tick themselves off in place, new ones join at the bottom.
        const live = new Map(p.map((i) => [i.key, i]));
        const cur = rowsRef.current;
        const have = new Set(cur.map((r) => r.key));
        put([...cur.map((r) => (live.has(r.key) && !r.gone ? live.get(r.key)! : r)), ...p.filter((i) => !have.has(i.key))]);
        finish(cur.filter((r) => !r.gone && !live.has(r.key)).map((r) => r.key));
        markSeen(p);
        return;
      }
      put(p);
      setDone(0);
      // Don't re-open on every page or right after finishing one item: only when there's something new since it was
      // last shown this visit, or on the 15-minute nudge. The 🔔 chip always reopens it.
      let seen = new Set<string>();
      try { seen = new Set(JSON.parse(sessionStorage.getItem(`${store}-seen`) ?? "[]")); } catch { /* ignore */ }
      const fresh = p.some((i) => !seen.has(i.key));
      // Don't pull someone off an order/enquiry they're working on, a signature, or a hard "running late" alert
      const busy = busyHrefs.includes(window.location.pathname) || document.body.dataset[HARD_FLAG] === "1" || document.body.dataset[SIGNING_FLAG] === "1";
      const on = p.length > 0 && !busy && !(s.until && s.until > Date.now()) && (force || fresh);
      if (on) markSeen(p);
      show(on);
    };
    const first = setTimeout(() => check(), 600); // let the page settle first
    const again = setInterval(() => check(true), 15 * 60_000);
    const accepted = () => setTimeout(() => check(), 400);
    window.addEventListener(LEGAL_EVENT, accepted);
    return () => { clearTimeout(first); clearInterval(again); window.removeEventListener(LEGAL_EVENT, accepted); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- re-check only when the reminders change, not on every refresh
  }, [items.map((i) => `${i.key}\u0000${i.text}`).join("|"), store, role, path]);

  /** ✓ — off the list for everyone at the company today. Shown done straight away; put back if it didn't save. */
  const tick = (key: string) => {
    const row = rowsRef.current.find((r) => r.key === key);
    finish([key]);
    start(async () => {
      const r = await tickReminder(key).catch(() => ({ ok: false as const, error: "Couldn't save that — check your signal and try again." }));
      if (r.ok || !row) return;
      put([...rowsRef.current.filter((x) => x.key !== key), row]);
      setDone((d) => Math.max(0, d - 1));
      if (!openRef.current) show(true);
      window.dispatchEvent(new CustomEvent("rl-toast", { detail: r.error }));
    });
  };
  const hideAll = () => { const s = read(); write({ ...s, hidden: [...new Set([...(s.hidden ?? []), ...items.map((i) => i.key)])] }); put([]); show(false); };
  const snooze = () => { write({ ...read(), until: Date.now() + SNOOZE }); show(false); };
  const reopen = () => { const p = pending(read()); put(p); setDone(0); show(p.length > 0); };

  const left = rows.filter((r) => !r.gone);
  if (!open) {
    if (!left.length) return null;
    return (
      <button type="button" onClick={reopen} className={`fixed ${stickyBar ? "bottom-24" : "bottom-4"} left-4 z-[55] inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-white shadow-lg print:hidden`}>
        🔔 {left.length} to do
      </button>
    );
  }

  const total = left.length + done;
  const warn = left.filter((i) => i.level === "warning").length;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-3 sm:items-center print:hidden" role="dialog" aria-modal="true" aria-labelledby="remind-title">
      <div className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col rounded-2xl bg-card p-4 shadow-2xl ring-1 ring-edge">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-2xl" aria-hidden>🔔</span>
          <h2 id="remind-title" className="text-lg font-bold">Waiting on you ({left.length})</h2>
          {warn > 0 && <span className="rounded-full bg-bad-tint px-2 py-0.5 text-xs font-semibold text-bad">{warn} urgent</span>}
          <button type="button" onClick={() => show(false)} className="ml-auto grid size-10 place-items-center rounded-lg text-mute hover:bg-slate-100" aria-label="Close">✕</button>
        </div>
        <div className="mt-2">
          <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-2 rounded-full bg-brand transition-all" style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></div>
          <p className="mt-1 text-xs text-mute" aria-live="polite">{left.length ? `${done} of ${total} done — Go opens it. Anything finished comes off the list for the whole team.` : "All done — nice work 🎉"}</p>
        </div>
        <ul className="mt-3 min-h-0 flex-1 space-y-2 overflow-auto sm:max-h-[55vh]">
          {rows.map((i) => (
            <li key={i.key} className={`flex items-start gap-2 rounded-xl border p-3 text-sm transition-opacity duration-700 ${i.gone ? "border-edge opacity-40" : i.level === "warning" ? "border-red-200 bg-bad-tint/50" : "border-edge"}`}>
              <span className={`min-w-0 flex-1 ${i.gone ? "line-through" : ""}`}>{i.text}</span>
              {i.gone ? <span className="inline-flex min-h-10 shrink-0 items-center px-2 font-semibold text-good">✓ Done</span> : (
                <>
                  <Link href={i.href} onClick={() => show(false)} className="inline-flex min-h-10 shrink-0 items-center rounded-lg bg-brand px-3 font-semibold text-white">Go</Link>
                  <button type="button" onClick={() => tick(i.key)} aria-label={`Done — take it off everyone's list: ${i.text}`} title="Done — takes it off the list for everyone here today" className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg border border-edge font-bold text-good">✓</button>
                </>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-1 text-xs text-mute">✓ takes it off the list for everyone here today. It comes back tomorrow if it still needs doing.</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button className="min-h-11 rounded-lg border border-edge font-semibold" onClick={snooze}>Remind me in 1 hour</button>
          <button className="min-h-11 rounded-lg border border-edge font-semibold" onClick={hideAll} title="Just for you — the rest of the team still sees them">Hide all for today</button>
        </div>
      </div>
    </div>
  );
}
