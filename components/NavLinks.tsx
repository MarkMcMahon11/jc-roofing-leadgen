"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Activity, Boxes, CalendarDays, ClipboardList, CloudSun, Contact, Factory, FileSignature, Hammer, HardHat, Inbox, LayoutGrid, MessagesSquare, Network, Package, PoundSterling, ShieldCheck, TrendingUp, Truck, Users, type LucideIcon } from "lucide-react";

// One icon per section for the floating side rail (laptops and tablets)
const ICON: Record<string, LucideIcon> = {
  Dashboard: LayoutGrid, Jobs: Hammer, Enquiries: Inbox, Schedule: CalendarDays, "Crew & time": Users, Materials: Package,
  Money: PoundSterling, Customers: Contact, Safety: ShieldCheck, Weather: CloudSun,
  Orders: ClipboardList, Deliveries: Truck, Stock: Boxes, Manufacturers: Factory, Sales: TrendingUp,
  Network: Network, "All activity": Activity, "All orders": ClipboardList, "Ask Foreman": HardHat, Messages: MessagesSquare, Records: FileSignature,
};

export type NavGroup = { href: string; label: string; subs: { href: string; label: string }[] };

/**
 * One row of main sections that fits on a laptop screen; a section with several pages (Money · Profit · Spend) shows
 * them as a second row of tabs while you're in it. Phones scroll the rows sideways.
 */
/** The section (and the exact link) the current page belongs to: the most specific match; the dashboard only on its own page. */
function useSection(groups: NavGroup[], base: string) {
  const path = usePathname();
  const all = groups.flatMap((g) => [g.href, ...g.subs.map((s) => s.href)]);
  const hit = (h: string) => (h === base ? path === h : path === h || path.startsWith(h + "/"));
  const best = all.filter(hit).sort((a, b) => b.length - a.length)[0];
  return { path, best, group: groups.find((g) => g.href === best || g.subs.some((s) => s.href === best)) };
}

/** Laptops / tablets: a floating glass rail of round icons on the left (rendered outside the glass header, which would trap it). */
export function SideRail({ groups, base }: { groups: NavGroup[]; base: string }) {
  const { group } = useSection(groups, base);
  return (
    <>
      {/* Laptops / tablets: a floating glass rail of round icons on the left; the current section is filled in */}
      <nav aria-label="Main" className="side-rail fixed left-4 top-1/2 z-40 hidden -translate-y-1/2 flex-col gap-2 rounded-full p-2.5 lg:flex print:hidden">
        {groups.map((g) => {
          const Icon = ICON[g.label] ?? LayoutGrid;
          const on = g === group;
          return (
            <Link key={g.href} href={g.href} aria-current={on ? "page" : undefined} aria-label={g.label} title={g.label}
              className={`rail-btn group relative grid size-12 place-items-center rounded-full ${on ? "rail-on" : ""}`}>
              <Icon size={21} strokeWidth={1.8} aria-hidden />
              <span className="rail-tip pointer-events-none absolute left-full ml-3 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">{g.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}

export function NavLinks({ groups, base }: { groups: NavGroup[]; base: string }) {
  const { path, best, group } = useSection(groups, base);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => { nav.current?.querySelector("[aria-current=page]")?.scrollIntoView({ inline: "center", block: "nearest" }); }, [path]);
  const tab = (on: boolean) => `block border-b-2 px-3 py-2.5 text-sm font-medium ${on ? "border-white text-white" : "border-transparent text-white/90 hover:text-white"}`;
  return (
    <>
      <nav ref={nav} aria-label="Main sections" className="mx-auto max-w-6xl overflow-x-auto px-2 lg:hidden [mask-image:linear-gradient(to_right,black_85%,transparent)] lg:[mask-image:none]">
        <ul className="flex gap-0.5 whitespace-nowrap">
          {groups.map((g) => (
            <li key={g.href}><Link href={g.href} aria-current={g === group ? "page" : undefined} className={tab(g === group)}>{g.label}</Link></li>
          ))}
        </ul>
      </nav>
      {group && group.subs.length > 1 && (
        <nav aria-label={group.label} className="border-t border-white/10 bg-black/10">
          <ul className="mx-auto flex max-w-6xl gap-1 overflow-x-auto whitespace-nowrap px-3 py-1.5">
            {group.subs.map((s) => {
              const on = s.href === best;
              return <li key={s.href}><Link href={s.href} aria-current={on ? "true" : undefined} className={`inline-flex min-h-9 items-center rounded-full px-3 text-[13px] font-semibold ${on ? "" : "text-white/85 hover:bg-white/15"}`} style={on ? { background: "rgba(255,255,255,0.92)", color: "#0f172a" } : undefined}>{s.label}</Link></li>;
            })}
          </ul>
        </nav>
      )}
    </>
  );
}
