"use client";
// Small confirmation banner at the bottom of the screen. Anything can show one with: window.dispatchEvent(new CustomEvent("rl-toast", { detail: "text" }))
import { useEffect, useState } from "react";

export function Toast() {
  const [text, setText] = useState("");
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = (e: Event) => { setText(String((e as CustomEvent).detail ?? "")); clearTimeout(t); t = setTimeout(() => setText(""), 6000); };
    window.addEventListener("rl-toast", on);
    return () => { window.removeEventListener("rl-toast", on); clearTimeout(t); };
  }, []);
  if (!text) return null;
  return (
    <div role="status" aria-live="polite" className="fixed inset-x-3 bottom-20 z-[70] mx-auto flex max-w-lg items-start gap-3 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white shadow-2xl print:hidden">
      <span className="min-w-0 flex-1">{text}</span>
      <button type="button" onClick={() => setText("")} aria-label="Close" className="-m-1 grid size-8 shrink-0 place-items-center rounded-lg hover:bg-white/15">✕</button>
    </div>
  );
}
