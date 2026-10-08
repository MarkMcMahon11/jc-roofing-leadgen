"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type Mode = "system" | "light" | "dark";
const NEXT: Record<Mode, Mode> = { system: "light", light: "dark", dark: "system" };
const LABEL: Record<Mode, string> = { system: "Theme: follows your device", light: "Theme: light", dark: "Theme: dark" };

function apply(mode: Mode) {
  const dark = mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0e131a" : "#0f5c4d");
}

/** Sun / moon / auto switch. `floating` shows it bottom-right on pages without the app header. */
export function ThemeToggle({ floating = false, className = "" }: { floating?: boolean; className?: string }) {
  // Read the saved choice on first render (the icon may differ from the server's, hence suppressHydrationWarning below).
  const [mode, setMode] = useState<Mode>(() => {
    if (typeof window === "undefined") return "system";
    try { return (localStorage.getItem("theme") as Mode) || "system"; } catch { return "system"; }
  });
  const path = usePathname();
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => { if (((localStorage.getItem("theme") as Mode) || "system") === "system") apply("system"); };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  if (floating && /^\/(r|s|admin)(\/|$)/.test(path)) return null; // those pages have it in the header
  const click = () => {
    const m = NEXT[mode];
    setMode(m);
    try { localStorage.setItem("theme", m); } catch { /* private mode */ }
    apply(m);
  };
  const icon = mode === "light" ? "☀️" : mode === "dark" ? "🌙" : "🌓";
  return (
    <button type="button" onClick={click} aria-label={LABEL[mode]} title={LABEL[mode]} suppressHydrationWarning
      className={floating ? `fixed bottom-4 right-4 z-50 grid size-11 place-items-center rounded-full bg-card text-lg shadow-lg ring-1 ring-edge print:hidden ${className}` : `grid size-10 place-items-center rounded-lg text-lg hover:bg-white/10 ${className}`}>
      <span aria-hidden suppressHydrationWarning>{icon}</span>
    </button>
  );
}
