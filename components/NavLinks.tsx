"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export function NavLinks({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => { nav.current?.querySelector("[aria-current=page]")?.scrollIntoView({ inline: "center", block: "nearest" }); }, [path]);
  const active = (href: string) => path === href || (href.split("/").length > 2 && path.startsWith(href + "/") && !items.some((i) => i.href !== href && i.href.startsWith(href) && path.startsWith(i.href)));
  return (
    // Scrolls sideways on phones; the fade on the right hints there's more.
    <nav ref={nav} className="mx-auto max-w-6xl overflow-x-auto px-2 [mask-image:linear-gradient(to_right,black_85%,transparent)] sm:[mask-image:none]">
      <ul className="flex gap-1 whitespace-nowrap">
        {items.map((i) => (
          <li key={i.href}>
            <Link href={i.href} aria-current={active(i.href) ? "page" : undefined} className={`block border-b-2 px-3 py-2.5 text-sm font-medium ${active(i.href) ? "border-white text-white" : "border-transparent text-white/75 hover:text-white"}`}>{i.label}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
