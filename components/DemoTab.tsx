"use client";
import { useFormStatus } from "react-dom";

/** One side of the main page's Demo 1 / Demo 2 switch (sits in a form posting to switchDemo). Clear glass; the chosen one has a lit edge. */
export function DemoTab({ name, blurb, on }: { name: string; blurb: string; on: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={on || pending} aria-pressed={on}
      className={`block min-h-14 w-full rounded-xl border px-4 py-2.5 text-left text-ink transition ${on ? "clear-glass clear-glass-on" : "border-transparent hover:border-[color:var(--color-edge)] disabled:opacity-70"}`}>
      <span className="flex items-center gap-2 text-sm font-bold">
        {on && <span className="size-2 shrink-0 rounded-full bg-brand" aria-hidden />}
        {pending ? "Switching…" : name}
      </span>
      <span className="block text-xs text-mute">{blurb}</span>
    </button>
  );
}
