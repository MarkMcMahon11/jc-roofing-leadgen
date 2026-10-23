import Link from "next/link";
import { AlertTriangle, Bell, Camera, ClipboardCheck, Clock, CloudRain, HardHat, PackageCheck, PackageSearch, PackageX, Phone, PoundSterling, ShieldAlert, Truck, ChevronRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type Alert = { text: string; href: string; level: "info" | "action" | "warning" };

/** A picture for each kind of alert, worked out from its wording and link (no emoji). */
function iconFor(a: Alert): LucideIcon {
  const t = a.text.toLowerCase();
  if (/not accepted|waiting for/.test(t)) return Clock;
  if (/running low|will be short|materials/.test(t)) return HardHat;
  if (/out of stock|nothing ordered/.test(t)) return PackageX;
  if (/purchase order|approve & order|reorder/.test(t)) return ClipboardCheck;
  if (/photo|still out on the van/.test(t)) return Camera;
  if (/manufacturer delivery|book it in|lorry|on the road/.test(t)) return PackageCheck;
  if (/ready to load|van|deliver/.test(t)) return Truck;
  if (/not picked|pick/.test(t)) return PackageSearch;
  if (/collection|call/.test(t)) return Phone;
  if (/invoice|overdue|cis|paid|£/.test(t)) return PoundSterling;
  if (/rams|scaffold|asbestos|card|insurance|safety/.test(t)) return ShieldAlert;
  if (/rain|wind|ice|hail|weather|frost/.test(t)) return CloudRain;
  if (/problem|declined|cracked|short/.test(t)) return AlertTriangle;
  return Bell;
}
const clean = (t: string) => t.replace(/^[^\p{L}\p{N}]+/u, ""); // drop leading emoji / symbols — the icon does that job

const LEVEL = {
  warning: { rail: "bg-bad", chip: "bg-bad-tint text-bad", label: "Urgent" },
  action: { rail: "bg-amber-500", chip: "bg-warn-tint text-warn", label: "To do" },
  info: { rail: "bg-slate-400", chip: "bg-slate-100 text-slate-700", label: "FYI" },
} as const;

/** The "Needs you" box on every dashboard: one compact row (counts + the most urgent item), closed by default so it
 *  never takes over the page. Tap it and the full list opens right underneath — most urgent first, each row opens the
 *  place to fix it. Hard late alerts still pop up separately, so nothing urgent is hidden by closing this. */
export function Alerts({ alerts }: { alerts: Alert[] }) {
  if (!alerts.length) return null;
  const order = { warning: 0, action: 1, info: 2 } as const;
  const sorted = [...alerts].sort((a, b) => order[a.level] - order[b.level]);
  const count = (l: Alert["level"]) => alerts.filter((a) => a.level === l).length;
  const top = sorted[0];
  return (
    <details className="needs-you surface group/ny mb-5 min-w-0">
      <summary data-guide="Everything waiting on you — tap to open the list" className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-xl ${LEVEL[top.level].chip}`}><Bell size={17} strokeWidth={2.2} /></span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <b className="text-[15px] tracking-tight">Needs you</b>
            <span className="tabular text-sm text-mute">{alerts.length}</span>
            {(["warning", "action", "info"] as const).filter((l) => count(l)).map((l) => (
              <span key={l} className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${LEVEL[l].chip}`}>{count(l)} {LEVEL[l].label.toLowerCase()}</span>
            ))}
          </span>
          <span className="mt-0.5 block truncate text-sm text-mute group-open/ny:hidden">Most urgent: {clean(top.text)}</span>
        </span>
        <span className="shrink-0 text-sm font-semibold text-brand"><span className="group-open/ny:hidden">Open</span><span className="hidden group-open/ny:inline">Close</span></span>
        <ChevronRight aria-hidden size={18} className="shrink-0 text-mute transition-transform group-open/ny:rotate-90" />
      </summary>
      <ul className="max-h-[60vh] divide-y divide-edge/60 overflow-y-auto overscroll-contain border-t border-edge/70 py-1">
        {sorted.map((a, i) => {
          const Icon = iconFor(a);
          return (
            <li key={i}>
              <Link href={a.href} className="group relative flex min-h-12 items-center gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-brand-tint/50 focus-visible:bg-brand-tint/50 focus-visible:outline-none">
                <span aria-hidden className={`absolute inset-y-2 left-0 w-[3px] rounded-r-full ${LEVEL[a.level].rail}`} />
                <span aria-hidden className={`grid size-8 shrink-0 place-items-center rounded-lg ${LEVEL[a.level].chip}`}><Icon size={16} strokeWidth={2.2} /></span>
                <span className="min-w-0 flex-1 leading-snug">{clean(a.text)}</span>
                <span className="sr-only">{LEVEL[a.level].label}</span>
                <ChevronRight aria-hidden size={18} className="shrink-0 text-mute transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
              </Link>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
