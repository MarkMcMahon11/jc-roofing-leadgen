"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { Reminder } from "@/lib/reminders";

const SNOOZE = 60 * 60_000;

/**
 * Pop-up of everything waiting on this person. Shows when they open the app (and every 15 minutes while it's open)
 * until each item is sorted. "Remind me in 1 hour" snoozes everything; "Done for today" hides the current items until tomorrow
 * (anything new still pops up). Remembered on this device only.
 */
export function ReminderPopup({ items, userId }: { items: Reminder[]; userId: string }) {
  const store = `rl-remind-${userId}`;
  const [shown, setShown] = useState<Reminder[]>([]);
  const open = shown.length > 0;
  const setOpen = (v: boolean) => { if (!v) setShown([]); };
  useEffect(() => {
    const check = () => {
      let s: { until?: number; day?: string; hidden?: string[] } = {};
      try { s = JSON.parse(localStorage.getItem(store) ?? "{}"); } catch { /* ignore */ }
      const today = new Date().toDateString();
      const hidden = s.day === today ? new Set(s.hidden ?? []) : new Set<string>();
      const fresh = items.filter((i) => !hidden.has(i.key));
      setShown(s.until && s.until > Date.now() ? [] : fresh);
    };
    const first = setTimeout(check, 600); // let the page settle first
    const again = setInterval(check, 15 * 60_000);
    return () => { clearTimeout(first); clearInterval(again); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- re-check only when the set of reminders changes, not on every refresh
  }, [items.map((i) => i.key).join("|"), store]);

  if (!open) return null;
  const save = (v: { until?: number; day?: string; hidden?: string[] }) => {
    try {
      const old = JSON.parse(localStorage.getItem(store) ?? "{}");
      const today = new Date().toDateString();
      const keep = old.day === today ? old : {};
      localStorage.setItem(store, JSON.stringify({ ...keep, ...v, hidden: [...new Set([...(keep.hidden ?? []), ...(v.hidden ?? [])])], day: v.day ?? keep.day }));
    } catch { /* ignore */ }
    setOpen(false);
  };
  const warn = shown.filter((i) => i.level === "warning").length;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-3 sm:items-center print:hidden" role="dialog" aria-modal="true" aria-labelledby="remind-title">
      <div className="w-full max-w-lg rounded-2xl bg-card p-4 shadow-2xl ring-1 ring-edge">
        <div className="flex items-center gap-2">
          <span className="text-2xl" aria-hidden>🔔</span>
          <h2 id="remind-title" className="text-lg font-bold">Waiting on you ({shown.length})</h2>
          {warn > 0 && <span className="rounded-full bg-bad-tint px-2 py-0.5 text-xs font-semibold text-bad">{warn} urgent</span>}
        </div>
        <ul className="mt-3 max-h-[50vh] space-y-2 overflow-auto">
          {shown.slice(0, 12).map((i) => (
            <li key={i.key} className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${i.level === "warning" ? "border-red-200 bg-bad-tint/50" : "border-edge"}`}>
              <span className="min-w-0 flex-1">{i.text}</span>
              <Link href={i.href} onClick={() => setOpen(false)} className="inline-flex min-h-10 shrink-0 items-center rounded-lg bg-brand px-3 font-semibold text-white">Go</Link>
            </li>
          ))}
        </ul>
        {shown.length > 12 && <p className="mt-1 text-xs text-mute">+{shown.length - 12} more on your dashboard</p>}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button className="min-h-11 rounded-lg border border-edge font-semibold" onClick={() => save({ until: Date.now() + SNOOZE })}>Remind me in 1 hour</button>
          <button className="min-h-11 rounded-lg border border-edge font-semibold" onClick={() => save({ day: new Date().toDateString(), hidden: items.map((i) => i.key) })}>Done for today</button>
        </div>
      </div>
    </div>
  );
}
