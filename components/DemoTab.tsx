"use client";
import { useFormStatus } from "react-dom";

/** One side of the main page's Demo 1 / Demo 2 switch (sits in a form posting to switchDemo). */
export function DemoTab({ name, blurb, on }: { name: string; blurb: string; on: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={on || pending} aria-pressed={on}
      className={`block min-h-14 w-full rounded-xl px-4 py-2.5 text-left transition ${on ? "bg-brand text-white shadow-sm" : "text-ink hover:bg-brand-tint disabled:opacity-70"}`}>
      <span className="block text-sm font-bold">{pending ? "Switching…" : name}</span>
      <span className={`block text-xs ${on ? "text-white/80" : "text-mute"}`}>{blurb}</span>
    </button>
  );
}
