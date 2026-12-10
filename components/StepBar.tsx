"use client";
import { useState } from "react";

export type StepInfo = { key: string; label: string; state: "done" | "current" | "todo"; headline: string; lines: string[] };

/** The order's progress steps: tap one to see what happened (or what happens next) at that step. */
export function StepBar({ steps }: { steps: StepInfo[] }) {
  const current = Math.max(0, steps.findIndex((s) => s.state === "current"));
  const [sel, setSel] = useState<number | null>(current);
  const s = sel === null ? null : steps[sel];
  return (
    <div>
      <ol className="grid overflow-hidden rounded-xl border border-edge bg-card text-[10px] font-medium leading-tight sm:text-xs" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((st, i) => (
          <li key={st.key} className={i ? "border-l border-white/30" : ""}>
            <button type="button" onClick={() => setSel(sel === i ? null : i)} aria-expanded={sel === i}
              className={`flex min-h-11 w-full min-w-0 items-center justify-center px-0.5 py-2 text-center [overflow-wrap:anywhere] ${st.state !== "todo" ? "bg-brand text-white" : "text-mute hover:bg-slate-50"} ${sel === i ? "underline decoration-2 underline-offset-4" : ""}`}>
              {st.label}
            </button>
          </li>
        ))}
      </ol>
      {s && (
        <div className="mt-2 rounded-xl border border-edge bg-card p-3 text-sm shadow-sm" role="region" aria-label={`${s.label} details`}>
          <div className="flex items-center gap-2 font-semibold">
            <span className={`size-2.5 rounded-full ${s.state === "done" ? "bg-good" : s.state === "current" ? "bg-amber-500" : "bg-slate-400"}`} />
            {s.label} — {s.headline}
          </div>
          {s.lines.length > 0 && <ul className="mt-1 list-disc space-y-0.5 pl-5 text-mute">{s.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
        </div>
      )}
    </div>
  );
}
