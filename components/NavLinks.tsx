"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLinks({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  const active = (href: string) => path === href || (href.split("/").length > 2 && path.startsWith(href + "/") && !items.some((i) => i.href !== href && i.href.startsWith(href) && path.startsWith(i.href)));
  return (
    <nav className="mx-auto max-w-6xl overflow-x-auto px-2">
      <ul className="flex gap-1 whitespace-nowrap">
        {items.map((i) => (
          <li key={i.href}>
            <Link href={i.href} className={`block border-b-2 px-3 py-2 text-sm font-medium ${active(i.href) ? "border-white text-white" : "border-transparent text-white/75 hover:text-white"}`}>{i.label}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
