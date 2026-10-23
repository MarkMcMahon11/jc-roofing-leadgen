// One-tap shortcuts on each dashboard, like the round action buttons on a banking card: an outlined circle with the
// icon, the label underneath. What shows depends on the person's role.
import Link from "next/link";
import { Wallet, Boxes, CalendarDays, ClipboardList, Clock, Hammer, Inbox, PackagePlus, PhoneCall, Search, ShieldCheck, Truck, type LucideIcon } from "lucide-react";
import type { Role } from "@/lib/types";

type A = { href: string; label: string; Icon: LucideIcon };
const SETS: Record<string, A[]> = {
  "roofer:owner": [{ href: "/r/orders/new", label: "New order", Icon: PackagePlus }, { href: "/r/jobs/new", label: "New job", Icon: Hammer }, { href: "/r/enquiries", label: "Enquiries", Icon: Inbox }, { href: "/r/find", label: "Find", Icon: Search }, { href: "/r/schedule", label: "Schedule", Icon: CalendarDays }],
  "roofer:office": [{ href: "/r/orders/new", label: "New order", Icon: PackagePlus }, { href: "/r/jobs/new", label: "New job", Icon: Hammer }, { href: "/r/enquiries", label: "Enquiries", Icon: Inbox }, { href: "/r/find", label: "Find", Icon: Search }, { href: "/r/schedule", label: "Schedule", Icon: CalendarDays }],
  "roofer:crew": [{ href: "/r/clock", label: "Clock in", Icon: Clock }, { href: "/r/hours", label: "My hours", Icon: Wallet }, { href: "/r/find", label: "Find", Icon: Search }, { href: "/r/deliveries", label: "Deliveries", Icon: Truck }, { href: "/r/safety", label: "Safety", Icon: ShieldCheck }],
  "supplier:manager": [{ href: "/s/orders/new", label: "Phone order", Icon: PhoneCall }, { href: "/s/orders", label: "Orders", Icon: ClipboardList }, { href: "/s/deliveries", label: "Deliveries", Icon: Truck }, { href: "/s/stock", label: "Stock", Icon: Boxes }, { href: "/s/reorder", label: "Reorder", Icon: PackagePlus }],
  "supplier:counter": [{ href: "/s/orders/new", label: "Phone order", Icon: PhoneCall }, { href: "/s/orders", label: "Orders", Icon: ClipboardList }, { href: "/s/stock", label: "Stock", Icon: Boxes }, { href: "/s/deliveries", label: "Deliveries", Icon: Truck }],
  "supplier:yard": [{ href: "/s/orders", label: "Orders", Icon: ClipboardList }, { href: "/s/stock", label: "Stock", Icon: Boxes }, { href: "/s/deliveries", label: "Deliveries", Icon: Truck }],
  "supplier:driver": [{ href: "/s/deliveries", label: "Deliveries", Icon: Truck }, { href: "/s/orders", label: "Orders", Icon: ClipboardList }],
};

export function QuickActions({ kind, role }: { kind: string; role: Role }) {
  const items = SETS[`${kind}:${role}`];
  if (!items) return null;
  return (
    <nav aria-label="Quick actions" className="mb-5 flex flex-wrap gap-x-5 gap-y-3 sm:gap-x-7">
      {items.map(({ href, label, Icon }) => (
        <Link key={href} href={href} className="group flex w-16 flex-col items-center gap-1.5 text-center text-xs font-medium">
          <span className="ring-icon size-14 text-brand transition group-hover:scale-105 group-hover:border-[color:var(--color-brand)] group-active:scale-95"><Icon size={22} strokeWidth={1.8} aria-hidden /></span>
          <span className="leading-tight">{label}</span>
        </Link>
      ))}
    </nav>
  );
}
