"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { PlaceTask as Task } from "@/lib/urgent";
import { clock } from "@/lib/format";

const HIDE = 10 * 60_000;
type Saved = { hrefs: string[]; hidden?: Record<string, number> };

/**
 * Keeps your place. Opening an order or enquiry that still needs you remembers it; if you get pulled onto another page
 * (or close the app), a bar stays at the top — "Unfinished: HR-1575 · Finish picking — Continue" — until it's done.
 * Half-done work (mid-pick) also asks before the tab is closed. Remembered on this device; clears itself once the
 * task is finished, because the server stops listing it.
 */
export function KeepPlace({ tasks, userId }: { tasks: Task[]; userId: string }) {
  const store = `rl-place-${userId}`;
  const path = usePathname();
  const [saved, setSaved] = useState<Saved>({ hrefs: [] });
  const open = new Map<string, Task[]>();
  for (const t of tasks) open.set(t.href, [...(open.get(t.href) ?? []), t]);
  const openKey = [...open.keys()].join("|");

  useEffect(() => {
    let s: Saved = { hrefs: [] };
    try { s = JSON.parse(localStorage.getItem(store) ?? "") as Saved; } catch { /* first visit */ }
    const live = new Set(openKey.split("|"));
    // Opening a page that still needs you marks it as your place (newest first); finished ones drop off
    const hrefs = [...(live.has(path) ? [path] : []), ...(s.hrefs ?? []).filter((h) => h !== path)].filter((h) => live.has(h)).slice(0, 6);
    const next = { hrefs, hidden: s.hidden ?? {} };
    try { localStorage.setItem(store, JSON.stringify(next)); } catch { /* private mode */ }
    // Also tell the server which pages to keep listing (only page paths — nothing personal)
    document.cookie = `rl_place_${userId}=${hrefs.join(",")}; path=/; max-age=${7 * 86_400}; samesite=lax`;
    setSaved(next); // eslint-disable-line react-hooks/set-state-in-effect -- reads this device's saved place after mount
  }, [path, openKey, store, userId]);

  // Half-done here: ask before the tab closes or reloads
  const here = open.get(path);
  const guard = !!here?.some((t) => t.guard);
  useEffect(() => {
    if (!guard) return;
    const stop = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", stop);
    return () => window.removeEventListener("beforeunload", stop);
  }, [guard]);

  // Hidden for 10 minutes at most, then it comes back
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 60_000); return () => clearInterval(i); }, []);

  const waiting = saved.hrefs.filter((h) => h !== path && open.has(h) && !((saved.hidden?.[h] ?? 0) > clock()));
  if (here) {
    return (
      <div className="border-t border-amber-300 text-sm print:hidden" style={{ background: "#fef3c7", color: "#78350f" }} role="status">
        <p className="mx-auto max-w-6xl px-4 py-1.5"><b>📌 You&apos;re on this until it&apos;s done:</b> {[...new Set(here.map((t) => t.next))].join(" · ")}.<span className="hidden sm:inline"> If you get called away, the app keeps your place and brings you back here.</span></p>
      </div>
    );
  }
  if (!waiting.length) return null;
  const h = waiting[0];
  const t = open.get(h)!;
  const hide = () => {
    const next = { ...saved, hidden: { ...saved.hidden, [h]: clock() + HIDE } };
    try { localStorage.setItem(store, JSON.stringify(next)); } catch { /* private mode */ }
    setSaved(next);
  };
  return (
    <div className="border-t-2 border-amber-400 text-sm print:hidden" style={{ background: "#fde047", color: "#7f1d1d" }} role="alert">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-1.5">
      <span className="font-bold">📌 Unfinished:</span>
      <span className="min-w-0 basis-full truncate font-semibold sm:basis-auto sm:flex-1 sm:whitespace-normal">{t[0].label} — {[...new Set(t.map((x) => x.next))].join(" · ")}{waiting.length > 1 ? ` (+${waiting.length - 1} more)` : ""}</span>
      <Link href={h} className="inline-flex min-h-10 items-center rounded-lg px-4 font-bold text-white" style={{ background: "#7f1d1d" }}>Continue →</Link>
      <button type="button" onClick={hide} className="inline-flex min-h-10 items-center rounded-lg px-2 font-semibold underline" title="Hide for 10 minutes">Later (10 min)</button>
      </div>
    </div>
  );
}
