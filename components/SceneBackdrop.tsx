"use client";
// The photo behind the app, in the Priscilla FIIT "Gym 3D" style: suppliers work in front of a metal roof under a storm
// sky ("yard"), the system owner in front of a lit dormer on a metal roof, roofers in front of a roofer on the
// rafters. Glass panels float over it (styles in globals.css, "Scene").
// The camera glides to a different spot of the photo for each section, the photo leans with the mouse (or the
// phone's tilt where no permission is needed) and drifts a little as you scroll. Homeowners and the start page keep
// the soft liquid backdrop. Everything stands still for anyone who prefers less motion, and while the tab is hidden.
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export type Scene = "yard" | "roof" | "owner";
export const sceneFor = (path: string): Scene | null =>
  /^\/admin(\/|$)/.test(path) ? "owner" : /^\/s(\/|$)/.test(path) ? "yard" : /^\/r(\/|$)/.test(path) ? "roof" : null;

/** Runs before first paint (layout <head>), so the right look shows straight away. Keep in step with sceneFor. */
export const SCENE_SCRIPT = `(function(){try{var p=location.pathname;var s=/^\\/admin(\\/|$)/.test(p)?"owner":/^\\/s(\\/|$)/.test(p)?"yard":/^\\/r(\\/|$)/.test(p)?"roof":"";if(s)document.documentElement.setAttribute("data-scene",s);}catch(e){}})();`;

const CAMS: Record<string, string> = {
  "": "home", orders: "orders", deliveries: "deliveries", stock: "stock", reorder: "stock", sales: "money", money: "money",
  spend: "money", profit: "money", jobs: "jobs", schedule: "jobs", clock: "crew", hours: "crew", timesheets: "crew", team: "crew", assign: "crew",
};
const camFor = (path: string) => CAMS[path.split("/")[2] ?? ""] ?? "other";

export function SceneBackdrop() {
  const path = usePathname();
  const scene = sceneFor(path);
  const img = useRef<HTMLDivElement>(null);

  // Keep <html data-scene> in step when moving between sides of the app (the glass styles read it).
  useEffect(() => {
    if (scene) document.documentElement.setAttribute("data-scene", scene);
    else document.documentElement.removeAttribute("data-scene");
  }, [scene]);

  // Parallax: the photo leans toward the mouse / phone tilt, eased every frame like a camera.
  useEffect(() => {
    const el = img.current;
    if (!el || !scene || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let px = 0, py = 0, tx = 0, ty = 0, raf = 0;
    const frame = () => {
      px += (tx - px) * 0.06; py += (ty - py) * 0.06;
      el.style.transform = `translate3d(${(px * 14).toFixed(2)}px, ${(py * 10).toFixed(2)}px, 0)`;
      raf = Math.abs(tx - px) + Math.abs(ty - py) > 0.002 && !document.hidden ? requestAnimationFrame(frame) : 0;
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const mouse = (e: PointerEvent) => { if (e.pointerType !== "mouse") return; tx = (e.clientX / innerWidth - 0.5) * -2; ty = (e.clientY / innerHeight - 0.5) * -2; kick(); };
    const tilt = (e: DeviceOrientationEvent) => { if (e.gamma == null || e.beta == null) return; tx = Math.max(-1, Math.min(1, e.gamma / 25)); ty = Math.max(-1, Math.min(1, (e.beta - 45) / 25)); kick(); };
    addEventListener("pointermove", mouse, { passive: true });
    addEventListener("deviceorientation", tilt, { passive: true }); // Android gives this freely; iPhones ask first, so they just stay still
    return () => { removeEventListener("pointermove", mouse); removeEventListener("deviceorientation", tilt); if (raf) cancelAnimationFrame(raf); };
  }, [scene]);

  if (!scene) return null;
  return (
    <div aria-hidden className="scene print:hidden" data-scene={scene} data-cam={camFor(path)}>
      <div className="scene-cam">
        <div ref={img} className="scene-img" />
      </div>
      <div className="scene-haze" />
    </div>
  );
}
