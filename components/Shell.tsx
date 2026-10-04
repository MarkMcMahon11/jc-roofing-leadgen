import Link from "next/link";
import { Bell, LogOut } from "lucide-react";
import { signOut } from "@/lib/actions";
import { ROLE_LABEL, type Me } from "@/lib/auth";
import { NavLinks } from "./NavLinks";
import type { Role } from "@/lib/types";

type Nav = { href: string; label: string; roles?: Role[] }[];

const ROOFER_NAV: Nav = [
  { href: "/r", label: "Dashboard" },
  { href: "/r/orders/new", label: "New order" },
  { href: "/r/orders", label: "Orders" },
  { href: "/r/spend", label: "Spend", roles: ["owner", "office"] },
];
const SUPPLIER_NAV: Nav = [
  { href: "/s", label: "Dashboard" },
  { href: "/s/orders", label: "Orders" },
  { href: "/s/orders/new", label: "Phone order", roles: ["manager", "counter"] },
  { href: "/s/deliveries", label: "Deliveries" },
  { href: "/s/stock", label: "Yard stock" },
  { href: "/s/incoming", label: "Incoming" },
  { href: "/s/reorder", label: "Reorder", roles: ["manager"] },
  { href: "/s/receive", label: "Goods in", roles: ["manager", "counter", "yard"] },
  { href: "/s/sales", label: "Sales", roles: ["manager"] },
  { href: "/s/import", label: "Import", roles: ["manager"] },
];
const ADMIN_NAV: Nav = [
  { href: "/admin", label: "Network" },
  { href: "/admin/activity", label: "All activity" },
  { href: "/admin/orders", label: "All orders" },
];

export function Shell({ me, children }: { me: Me; children: React.ReactNode }) {
  const { user, org, db } = me;
  const nav = (org.kind === "roofer" ? ROOFER_NAV : org.kind === "supplier" ? SUPPLIER_NAV : ADMIN_NAV).filter((n) => !n.roles || n.roles.includes(user.role));
  const unread = db.notifications.filter((n) => n.orgId === org.id && (!n.roles || n.roles.includes(user.role)) && !n.readBy.includes(user.id)).length;
  const base = org.kind === "roofer" ? "/r" : org.kind === "supplier" ? "/s" : "/admin";
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-black/10 text-white" style={{ background: org.color }}>
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <Link href={base} className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/15 text-sm font-bold">{org.short.slice(0, 2).toUpperCase()}</span>
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold leading-tight">{org.name}</span>
              <span className="block truncate text-xs text-white/80">{user.name} · {ROLE_LABEL[user.role]}</span>
            </span>
          </Link>
          <div className="ml-auto flex items-center gap-1">
            {org.kind !== "platform" && (
              <Link href={`${base}/notifications`} className="relative grid size-10 place-items-center rounded-lg hover:bg-white/10" aria-label={`Notifications (${unread} unread)`}>
                <Bell size={20} />
                {unread > 0 && <span className="absolute right-1 top-1 grid min-w-5 place-items-center rounded-full bg-amber-400 px-1 text-[11px] font-bold text-black">{unread > 99 ? "99+" : unread}</span>}
              </Link>
            )}
            <form action={signOut}>
              <button className="grid size-10 place-items-center rounded-lg hover:bg-white/10" aria-label="Switch role / sign out" title="Switch role"><LogOut size={19} /></button>
            </form>
          </div>
        </div>
        <NavLinks items={nav.map(({ href, label }) => ({ href, label }))} />
      </header>
      <div className="bg-amber-50 px-4 py-1.5 text-center text-xs text-amber-900">Demo · sample data · prices and stock levels are placeholders</div>
      <main className="mx-auto max-w-6xl px-4 py-5">{children}</main>
    </div>
  );
}
