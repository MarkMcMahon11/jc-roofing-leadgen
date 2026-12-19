"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { HOLO_FRAGMENT } from "./shader";

/**
 * The sign-in card as a graphite holographic card (after vgpu.sh/examples/holographic-card, MIT). A WebGPU canvas sits
 * behind the form; moving the pointer near the card lights the foil. Browsers without WebGPU (or reduced motion off
 * switch, or any failure) keep the normal card, so signing in never depends on the effect.
 */
export function HoloCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [on, setOn] = useState(false);

  useEffect(() => {
    const el = wrap.current;
    const cv = canvas.current;
    if (!el || !cv || !("gpu" in navigator)) return;
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      const { init, surface, effect, clock, frameLoop } = await import("vgpu");
      const { prepareShader } = await import("@vgpu/wgsl/prepare");
      const gpu = await init();
      if (disposed) return void gpu.dispose();
      const margin = 48; // the canvas is a little bigger than the card so the rim light and shadow are not clipped
      const size = () => {
        const r = el.getBoundingClientRect();
        return { w: r.width, h: r.height };
      };
      let { w, h } = size();
      // the shader works in canvas (device) pixels, the card is measured in CSS pixels
      const px2 = () => (cv.clientWidth > 0 ? output.size[0] / cv.clientWidth : 1);
      cv.style.inset = `-${margin}px`;
      const output = surface(gpu, cv, { dpr: [1, 2], alphaMode: "premultiplied" });
      const shader = effect(gpu, prepareShader(HOLO_FRAGMENT, "holo.wgsl"), {
        label: "signin-holographic-card",
        set: { params: { resolution: output.size, card: [w * px2(), h * px2()], tilt: [0, 0], pointer: [0.2, -0.25], hover: 0 } },
      });
      await shader.compile({ colors: [output.format] });
      if (disposed) return void gpu.dispose();

      const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
      let targetHover = 0, px = 0, py = 0, tx = 0, ty = 0, hover = 0, lx = 0.2, ly = -0.25;
      const move = (e: PointerEvent) => {
        if (!e.isPrimary) return;
        const r = el.getBoundingClientRect();
        // card edge = +-1, as the shader expects
        px = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
        py = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
        const dx = Math.max(0, Math.abs(px) - 1) * (r.width / 2);
        const dy = Math.max(0, Math.abs(py) - 1) * (r.height / 2);
        const reach = Math.max(r.width, r.height) * 0.9; // starts to glow about one card away
        const near = Math.max(0, 1 - Math.hypot(dx, dy) / reach);
        targetHover = near * near * (3 - 2 * near);
      };
      const leave = () => { targetHover = 0; };
      window.addEventListener("pointermove", move, { passive: true });
      window.addEventListener("pointerdown", move, { passive: true });
      document.documentElement.addEventListener("pointerleave", leave);
      const ro = new ResizeObserver(() => {
        ({ w, h } = size());
        shader.set({ params: { card: [w * px2(), h * px2()], resolution: output.size } });
      });
      ro.observe(el);
      const unResize = output.onResize(() => shader.set({ params: { resolution: output.size, card: [w * px2(), h * px2()] } }));
      const time = clock(gpu);
      frameLoop(gpu, (frame) => {
        const targetX = motion.matches ? 0 : Math.max(-1, Math.min(1, px)) * 0.16 * targetHover;
        const targetY = motion.matches ? 0 : -Math.max(-1, Math.min(1, py)) * 0.12 * targetHover;
        const k = motion.matches ? 1 : 1 - Math.exp(-10 * Math.min(time.deltaTime, 0.1));
        tx += (targetX - tx) * k;
        ty += (targetY - ty) * k;
        hover += (targetHover - hover) * k;
        if (targetHover > 0) { lx += (px - lx) * k; ly += (py - ly) * k; }
        shader.set({ params: { tilt: [tx, ty], pointer: [lx, ly], hover } });
        frame.pass(output, shader);
      }, { fps: 60 });
      cleanup = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerdown", move);
        document.documentElement.removeEventListener("pointerleave", leave);
        ro.disconnect();
        unResize();
        gpu.dispose();
      };
      setOn(true);
    })().catch((e: unknown) => console.warn("Holographic card unavailable, using the plain card:", (e as Error).message));
    return () => { disposed = true; setOn(false); cleanup(); };
  }, []);

  return (
    <div ref={wrap} data-theme={on ? "dark" : undefined} className={`relative ${className}`}>
      <canvas ref={canvas} aria-hidden className={`pointer-events-none absolute h-auto w-auto ${on ? "" : "opacity-0"}`} style={{ width: "calc(100% + 96px)", height: "calc(100% + 96px)" }} />
      <div className={`relative rounded-3xl p-7 sm:p-8 ${on ? "holo-face text-night" : "elev"}`}>{children}</div>
    </div>
  );
}
