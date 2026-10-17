"use client";
import { useFormStatus } from "react-dom";

/** A demo-bar switch button that shows it's working while the other side of the system opens. */
export function DemoChip({ label, on }: { label: string; on: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-current={on ? "page" : undefined}
      className={`inline-flex min-h-10 items-center rounded-full px-3 text-xs font-semibold ring-1 transition disabled:opacity-70 ${on ? "" : "bg-card ring-amber-300/70 hover:bg-amber-100"}`}
      style={on ? { background: "#fcd34d", color: "#3b2400", boxShadow: "inset 0 0 0 1px #f59e0b" } : undefined}>
      <span className={on ? "" : "text-ink"}>{pending ? "Opening…" : label}</span>
    </button>
  );
}
