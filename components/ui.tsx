import Link from "next/link";
import type { OrderStatus } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/engine";
import { Activity, AlertTriangle, Boxes, CalendarDays, ClipboardList, Contact, Hammer, PackageCheck, PoundSterling, Truck, Users } from "lucide-react";

/** A fitting icon for a stat from its label, so every tile gets the round outlined icon. */
function iconFor(label: string) {
  const l = label.toLowerCase();
  const I = /owed|paid|£|spend|sale|money|invoice|value|cost|profit|vat|price|margin|cis/.test(l) ? PoundSterling
    : /problem|overdue|late|missing|fix|urgent|out of stock|expired/.test(l) ? AlertTriangle
    : /deliver|van|road|arriv|lorr|on the way/.test(l) ? Truck
    : /pick|ready|load/.test(l) ? PackageCheck
    : /order|enquir|request|quote/.test(l) ? ClipboardList
    : /due|today|week|day|month|schedule/.test(l) ? CalendarDays
    : /stock|item|low|reorder|bay/.test(l) ? Boxes
    : /job|site|roof/.test(l) ? Hammer
    : /crew|hour|labour|worker|team|staff|clock/.test(l) ? Users
    : /customer|homeowner|repeat/.test(l) ? Contact
    : Activity;
  return <I size={20} strokeWidth={1.8} />;
}

export function Card({ title, action, children, className = "" }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`surface min-w-0 ${className}`}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-edge/70 px-4 py-3">
          <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
          {action}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

const TONES = {
  gray: "bg-slate-100 text-slate-700 ring-slate-300",
  blue: "bg-blue-50 text-blue-800 ring-blue-200",
  amber: "bg-warn-tint text-warn ring-amber-300",
  red: "bg-bad-tint text-bad ring-red-200",
  green: "bg-good-tint text-good ring-green-200",
  teal: "bg-brand-tint text-brand ring-teal-200",
  violet: "bg-violet-50 text-violet-800 ring-violet-200",
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ tone = "gray", children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}>{children}</span>;
}

const STATUS_TONE: Record<OrderStatus, Tone> = {
  submitted: "blue", accepted: "violet", picking: "amber", ready: "teal", dispatched: "teal", delivered: "green", collected: "green", cancelled: "gray",
};
export const StatusBadge = ({ s }: { s: OrderStatus }) => <Badge tone={STATUS_TONE[s]}>{STATUS_LABEL[s]}</Badge>;

export function Stat({ label, value, sub, tone, href, icon, i = 0 }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "bad" | "warn" | "good"; href?: string; icon?: React.ReactNode; i?: number }) {
  const color = tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : tone === "good" ? "text-good" : "text-ink";
  const bar = tone === "bad" ? "bg-bad" : tone === "warn" ? "bg-amber-500" : tone === "good" ? "bg-good" : "bg-brand";
  const body = (
    <div className={`surface stat-tile rise relative h-full overflow-hidden p-4 ${href ? "lift" : ""}`} style={{ "--i": i, "--tile-glow": tone === "bad" ? "var(--color-bad)" : tone === "warn" ? "#f59e0b" : tone === "good" ? "var(--color-good)" : "var(--co, var(--color-brand))" } as React.CSSProperties}>
      <span aria-hidden className={`absolute inset-x-0 top-0 h-[3px] ${bar} opacity-70`} />
      <div className="flex items-center gap-3">
        <span aria-hidden className={`ring-icon size-9 shrink-0 sm:size-12 ${color === "text-ink" ? "text-brand" : color} [&_svg]:size-4 sm:[&_svg]:size-5`}>{icon ?? iconFor(label)}</span>
        <div className="min-w-0">
          <div className="text-[12px] font-medium leading-tight text-mute">{label}</div>
          <div className={`mt-0.5 truncate text-[1.35rem] font-semibold leading-tight tracking-tight tabular sm:text-[1.65rem] ${color}`}>{value}</div>
        </div>
      </div>
      {sub && <div className="mt-2 text-xs text-mute">{sub}</div>}
    </div>
  );
  return href ? <Link href={href} className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-brand">{body}</Link> : body;
}

export const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-6 text-center text-sm text-mute">{children}</p>;

export const btn = "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold transition disabled:opacity-50";
export const btnPrimary = `${btn} bg-brand text-white hover:bg-brand-dark`;
export const btnGhost = `${btn} border border-edge bg-white text-ink hover:bg-slate-50`;
export const btnDanger = `${btn} border border-red-200 bg-white text-bad hover:bg-bad-tint`;
// 16px text so iPhones don't zoom in when a field is tapped.
export const input = "min-h-10 w-full rounded-lg border border-slate-400 bg-white px-3 text-base focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
/** A field with a fixed width instead of full width, e.g. field("w-24"). */
export const field = (w: string) => input.replace("w-full", w);
export const linkBtn = "inline-flex min-h-10 items-center text-sm font-medium";
export const label = "mb-1 block text-sm font-medium";

export function Table({ head, children }: { head: React.ReactNode[]; children: React.ReactNode }) {
  return (
    <div className="-mx-4 overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-edge text-left text-xs uppercase tracking-wide text-mute">
            {head.map((h, i) => <th key={i} className="px-4 py-2 font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-edge">{children}</tbody>
      </table>
    </div>
  );
}
