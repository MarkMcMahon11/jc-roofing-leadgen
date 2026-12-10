// A company's mark: their fitted logo (on the plate the logo assistant chose) or, with no logo, their initials.
// Used in the header and wherever homeowners see the company. Plain markup, so it works in server and client components.
import type { Org } from "@/lib/types";
import { tileSize } from "@/lib/logo-fit";

const PLATE = {
  none: { background: "transparent", boxShadow: "none" },
  light: { background: "rgba(255,255,255,0.92)", boxShadow: "0 1px 0 rgba(255,255,255,0.9) inset, 0 4px 12px -6px rgba(0,0,0,0.45)" },
  dark: { background: "rgba(15,23,42,0.78)", boxShadow: "0 1px 0 rgba(255,255,255,0.12) inset, 0 4px 12px -6px rgba(0,0,0,0.5)" },
} as const;

export function CompanyMark({ org, height = 36, onColor = false }: { org: Pick<Org, "short" | "color" | "logo" | "name">; height?: number; onColor?: boolean }) {
  const logo = org.logo;
  if (!logo) {
    return (
      <span aria-hidden className={`grid shrink-0 place-items-center rounded-xl text-sm font-bold ${onColor ? "bg-white/15 ring-1 ring-white/25 shadow-inner" : "text-white"}`} style={{ width: height, height, ...(onColor ? {} : { background: org.color }) }}>
        {org.short.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  const { w, h } = tileSize(logo.aspect, logo.scale, height);
  // Off the header (e.g. a white card), a logo that sat straight on the coloured header still needs its colour behind it
  const plate = !onColor && logo.plate === "none" ? { background: org.color, boxShadow: PLATE.light.boxShadow } : PLATE[logo.plate];
  return (
    <span className="grid shrink-0 place-items-center overflow-hidden rounded-xl" style={{ width: w, maxWidth: "30vw", height: h, padding: Math.round(h * 0.12), ...plate }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small inline company logo */}
      <img src={logo.src} alt={`${org.name.replace(" (demo)", "")} logo`} className="max-h-full max-w-full object-contain" draggable={false} />
    </span>
  );
}
