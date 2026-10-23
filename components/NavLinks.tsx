"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export type NavGroup = { href: string; label: string; subs: { href: string; label: string }[] };

/**
 * One row of main sections that fits on a laptop screen; a section with several pages (Money · Profit · Spend) shows
 * them as a second row of tabs while you're in it. Phones scroll the rows sideways.
 */
export function NavLinks({ groups, base }: { groups: NavGroup[]; base: string }) {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => { nav.current?.querySelector("[aria-current=page]")?.scrollIntoView({ inline: "center", block: "nearest" }); }, [path]);
  // The most specific link that matches the page (the dashboard only on its own page)
  const all = groups.flatMap((g) => [g.href, ...g.subs.map((s) => s.href)]);
  const hit = (h: string) => (h === base ? path === h : path === h || path.startsWith(h + "/"));
  const best = all.filter(hit).sort((a, b) => b.length - a.length)[0];
  const group = groups.find((g) => g.href === best || g.subs.some((s) => s.href === best));
  const tab = (on: boolean) => `block border-b-2 px-3 py-2.5 text-sm font-medium ${on ? "border-white text-white" : "border-transparent text-white/90 hover:text-white"}`;
  return (
    <>
      <nav ref={nav} aria-label="Main" className="mx-auto max-w-6xl overflow-x-auto px-2 [mask-image:linear-gradient(to_right,black_85%,transparent)] lg:[mask-image:none]">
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
