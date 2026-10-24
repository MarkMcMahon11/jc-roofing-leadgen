"use client";
// Interactive light for the glass: any clickable card (.lift) gets a soft glow that follows the
// pointer. One listener for the whole app, throttled to the screen's frame rate; nothing runs on touch-only phones.
import { useEffect } from "react";

export function GlassFX() {
  // Tab in the background: pause the drifting backdrop and hero light (battery)
  useEffect(() => {
    const sync = () => document.documentElement.classList.toggle("rl-paused", document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);
  useEffect(() => {
    if (!window.matchMedia("(hover: hover)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0, last: HTMLElement | null = null, x = 0, y = 0, target: EventTarget | null = null;
    const paint = () => {
      raf = 0;
      const el = (target as Element | null)?.closest?.(".lift") as HTMLElement | null; // clickable cards only, not whole lists
      const r = el?.getBoundingClientRect(); // measure before touching classes (no forced style flush)
      if (last && last !== el) last.classList.remove("glow-on");
      if (el && r) {
        el.style.setProperty("--mx", `${x - r.left}px`);
        el.style.setProperty("--my", `${y - r.top}px`);
        // tilt toward the pointer, gently: bigger cards tilt less (used by the scene look)
        const k = Math.min(1, 220 / Math.max(r.width, r.height));
        el.style.setProperty("--rx", `${(((y - r.top) / r.height - 0.5) * -6 * k).toFixed(2)}deg`);
        el.style.setProperty("--ry", `${(((x - r.left) / r.width - 0.5) * 6 * k).toFixed(2)}deg`);
        el.classList.add("glow-on");
      }
      last = el;
    };
    const move = (e: PointerEvent) => { x = e.clientX; y = e.clientY; target = e.target; if (!raf) raf = requestAnimationFrame(paint); };
    const leave = () => { last?.classList.remove("glow-on"); last = null; };
    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
    return () => { document.removeEventListener("pointermove", move); document.removeEventListener("pointerleave", leave); if (raf) cancelAnimationFrame(raf); };
  }, []);
  return null;
}
