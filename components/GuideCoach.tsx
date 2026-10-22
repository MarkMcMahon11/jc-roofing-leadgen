"use client";
// 🧭 Guide: on every page, says what to do next and can point at the exact button ("Show me" scrolls to it and makes it
// glow). Pages mark their key actions with data-guide="what to do" and data-guide-p="1–3" (3 = most important); the
// guide picks the most important one on screen. It opens by itself the first time a new step appears, then stays a
// small chip. With no marked action it explains the page.
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Compass, X } from "lucide-react";

const TIPS: [RegExp, string][] = [
  [/^\/r$/, "Your day at a glance. Anything red needs you first; tap any box to open it."],
  [/^\/r\/jobs\/[^/]+$/, "Everything about this job: crew, materials, deliveries, safety and photos."],
  [/^\/r\/jobs$/, "All your jobs. Tap one to see its crew, materials and deliveries."],
  [/^\/r\/enquiries/, "Homeowners asking for you. Send a quote, book a survey, or say you can't."],
  [/^\/r\/orders\/new/, "Pick a supplier, add items with + and –, choose the job and date, then send."],
  [/^\/r\/orders/, "Your materials orders. Tap one to follow it, check it in or report a problem."],
  [/^\/r\/deliveries/, "Every van heading to your sites, live. Tap a delivery to follow it."],
  [/^\/r\/find/, "Type what you need and how many — every supplier's stock and distance is checked."],
  [/^\/r\/clock/, "Clock in when you arrive on site and out when you leave."],
  [/^\/r\/money\/watch|^\/s\/watch/, "Automatic money checks. Approve or reject held orders; verify each item so nothing is lost."],
  [/^\/r\/money/, "Invoices: who owes what and what's overdue."],
  [/^\/s$/, "Your yard today. Red means late — open it first."],
  [/^\/s\/orders\/new/, "Logging a phone order: choose the roofer, add the items, then send — they get a copy to check."],
  [/^\/s\/orders/, "Orders in the yard. Open one to accept, pick, load or sign it off."],
  [/^\/s\/deliveries/, "Vans going out and lorries coming in, live."],
  [/^\/s\/stock/, "What's in the yard. Low items are flagged; tap one to count or reorder."],
  [/^\/find/, "Tell us what's wrong and where — then choose from verified local roofers."],
  [/^\/me/, "Your requests, quotes, live crew map and job history."],
];
type Step = { el: HTMLElement; text: string; p: number };

export function GuideCoach({ bottom = "bottom-20", who = "anon" }: { bottom?: string; who?: string }) {
  const store = `rl-guide-seen-${who}`; // per person, so a shared tablet doesn't hide someone else's hints
  const path = usePathname();
  const [step, setStep] = useState<Step | null>(null);
  const [open, setOpen] = useState(false);
  const seenRef = useRef<Set<string>>(new Set());

  const scan = useCallback(() => {
    const els = [...document.querySelectorAll<HTMLElement>("main [data-guide], [data-guide-global]")].filter((e) => e.offsetParent !== null && e.dataset.guide);
    const best = els.map((el) => ({ el, text: el.dataset.guide!, p: Number(el.dataset.guideP ?? 1) })).sort((a, b) => b.p - a.p)[0] ?? null;
    setStep(best);
    if (best && best.p >= 2) {
      const key = `${path}|${best.text}`;
      if (!seenRef.current.has(key)) {
        seenRef.current.add(key);
        try { localStorage.setItem(store, JSON.stringify([...seenRef.current].slice(-300))); } catch { /* private mode */ }
        setOpen(true); // a new step: say it once, then it waits in the chip
      }
    }
  }, [path, store]);

  useEffect(() => {
    try { seenRef.current = new Set(JSON.parse(localStorage.getItem(store) ?? "[]")); } catch { /* first visit */ }
  }, [store]);
  useEffect(() => {
    setOpen(false); // eslint-disable-line react-hooks/set-state-in-effect -- new page: close the old hint
    const t = setTimeout(scan, 900);
    let pending: ReturnType<typeof setTimeout> | null = null;
    const mo = new MutationObserver(() => { if (pending) clearTimeout(pending); pending = setTimeout(scan, 600); });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-guide"] });
    return () => { clearTimeout(t); if (pending) clearTimeout(pending); mo.disconnect(); };
  }, [path, scan]);

  const showMe = () => {
    if (!step) return;
    step.el.scrollIntoView({ behavior: "smooth", block: "nearest" }); // scroll-margin keeps it clear of the sticky header
    step.el.classList.add("guide-glow");
    setTimeout(() => step.el.classList.remove("guide-glow"), 4500);
    const focusable = step.el.matches("button, a, input, select, textarea") ? step.el : step.el.querySelector<HTMLElement>("button, a, input, select, textarea");
    setTimeout(() => focusable?.focus({ preventScroll: true }), 500);
    setOpen(false);
  };
  const tip = TIPS.find(([re]) => re.test(path))?.[1];
  if (!step && !tip) return null;

  return (
    <div className={`guide-coach fixed ${/\/orders\/new/.test(path) ? "bottom-40" : bottom} left-4 z-[54] max-w-[calc(100vw-2rem)] print:hidden`}>
      {open ? (
        <div className="w-80 max-w-full rounded-2xl border border-edge bg-card p-3.5 shadow-2xl" role="dialog" aria-label="Guide">
          <div className="flex items-start gap-2">
            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand"><Compass size={18} /></span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase tracking-wide text-brand">{step ? "Next step" : "This page"}</p>
              <p className="mt-0.5 font-semibold leading-snug">{step ? step.text : tip}</p>
              {step && tip && <p className="mt-1 text-xs text-mute">{tip}</p>}
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close guide" className="grid size-11 place-items-center rounded-lg text-mute hover:bg-slate-100 dark:hover:bg-white/10"><X size={16} /></button>
          </div>
          {step && <div className="mt-2.5 flex gap-2"><button type="button" onClick={showMe} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg bg-brand px-3 text-sm font-semibold text-white">Show me</button><button type="button" onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center rounded-lg border border-edge px-3 text-sm font-semibold">Got it</button></div>}
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-edge bg-card px-3.5 text-sm font-semibold shadow-lg" aria-label={step ? `Guide: next step — ${step.text}` : "Guide: what this page is for"}>
          <Compass size={16} className="text-brand" aria-hidden />{step ? "Next step" : "Guide"}
          {step && step.p >= 2 && <span className="size-2 rounded-full bg-amber-500" aria-hidden />}
        </button>
      )}
    </div>
  );
}
