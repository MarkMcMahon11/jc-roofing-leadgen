import Link from "next/link";
import { Bell, LogOut } from "lucide-react";
import { signInAs, signOut } from "@/lib/actions";
import { demoMode } from "@/lib/session";
import { ROLE_LABEL, type Me } from "@/lib/auth";
import { NavLinks } from "./NavLinks";
import { ThemeToggle } from "./ThemeToggle";
import { DemoSwitcher } from "./DemoSwitcher";
import { ReminderPopup } from "./ReminderPopup";
import { Toast } from "./Toast";
import { KeepPlace } from "./KeepPlace";
import { HardAlert } from "./HardAlert";
import { shellTasksNow } from "@/lib/urgent";
import { cookies } from "next/headers";
import { remindersNow } from "@/lib/reminders";
import type { Role } from "@/lib/types";

type Nav = { href: string; label: string; roles?: Role[] }[];

const ROOFER_NAV: Nav = [
  { href: "/r", label: "Dashboard" },
  { href: "/r/jobs", label: "Jobs" },
  { href: "/r/enquiries", label: "Enquiries", roles: ["owner", "office"] },
  { href: "/r/schedule", label: "Schedule" },
  { href: "/r/assign", label: "Crew", roles: ["owner", "office"] },
  { href: "/r/weather", label: "Weather map" },
  { href: "/r/clock", label: "Clock in" },
  { href: "/r/find", label: "Find materials" },
  { href: "/r/orders", label: "Orders" },
  { href: "/r/deliveries", label: "Deliveries" },
  { href: "/r/money", label: "Money", roles: ["owner", "office"] },
  { href: "/r/profit", label: "Profit", roles: ["owner", "office"] },
  { href: "/r/timesheets", label: "Timesheets", roles: ["owner", "office"] },
  { href: "/r/team", label: "Team", roles: ["owner", "office"] },
  { href: "/r/safety", label: "Safety" },
  { href: "/r/customers", label: "Customers", roles: ["owner", "office"] },
  { href: "/r/hire", label: "Hire", roles: ["owner", "office"] },
  { href: "/r/spend", label: "Spend", roles: ["owner", "office"] },
  { href: "/r/outbox", label: "Messages", roles: ["owner", "office"] },
  { href: "/r/guide", label: "What's new" },
  { href: "/legal", label: "Legal & privacy" },
];
const SUPPLIER_NAV: Nav = [
  { href: "/s", label: "Dashboard" },
  { href: "/s/orders", label: "Orders" },
  { href: "/s/orders/new", label: "Phone order", roles: ["manager", "counter"] },
  { href: "/s/deliveries", label: "Deliveries" },
  { href: "/s/stock", label: "Yard stock" },
  { href: "/s/manufacturers", label: "Manufacturers", roles: ["manager", "counter", "yard"] },
  { href: "/s/reorder", label: "Reorder", roles: ["manager"] },
  { href: "/s/sales", label: "Sales", roles: ["manager"] },
  { href: "/s/import", label: "Import", roles: ["manager"] },
  { href: "/legal", label: "Legal & privacy" },
];
const ADMIN_NAV: Nav = [
  { href: "/admin", label: "Network" },
  { href: "/admin/activity", label: "All activity" },
  { href: "/admin/orders", label: "All orders" },
  { href: "/legal", label: "Legal & privacy" },
];

export async function Shell({ me, children }: { me: Me; children: React.ReactNode }) {
  const { user, org, db } = me;
  const nav = (org.kind === "roofer" ? ROOFER_NAV : org.kind === "supplier" ? SUPPLIER_NAV : ADMIN_NAV).filter((n) => !n.roles || n.roles.includes(user.role));
  const unread = db.notifications.filter((n) => n.orgId === org.id && (!n.roles || n.roles.includes(user.role)) && (!n.userId || n.userId === user.id) && !n.readBy.includes(user.id)).length;
  // Pages this person left unfinished on this device (saved by KeepPlace) are always included
  const places = ((await cookies()).get(`rl_place_${user.id}`)?.value ?? "").split(",").filter((h) => h.startsWith("/")).slice(0, 6);
  const { keep, hard } = org.kind === "platform" ? { keep: [], hard: [] } : shellTasksNow(db, user, org, places);
  const base = org.kind === "roofer" ? "/r" : org.kind === "supplier" ? "/s" : "/admin";
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-white/10 text-white print:hidden" style={{ background: `linear-gradient(180deg, rgba(255,255,255,0.10), rgba(0,0,0,0.14)), ${org.color}`, boxShadow: "0 1px 0 rgba(255,255,255,0.12) inset, 0 10px 30px -18px rgba(0,0,0,0.6)" }}>
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <Link href={base} className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/15 text-sm font-bold ring-1 ring-white/25 shadow-inner">{org.short.slice(0, 2).toUpperCase()}</span>
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold leading-tight">{org.name}</span>
              <span className="block truncate text-xs text-white/80">{["owner", "office", "manager", "platform"].includes(user.role) ? ROLE_LABEL[user.role] : `${user.name} · ${ROLE_LABEL[user.role]}`}</span>
            </span>
          </Link>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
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
        {keep.length > 0 && <KeepPlace tasks={keep} userId={user.id} />}
      </header>
      {demoMode() && (
        <div className="border-b border-amber-200 bg-amber-50 text-xs text-amber-900 print:hidden">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5">
            <DemoSwitcher current={org.id} />
            {org.kind !== "platform" && <Link href={org.kind === "supplier" ? "/demo/suppliers" : "/demo/roofers"} className="inline-flex min-h-10 items-center font-semibold underline">← All {org.kind === "supplier" ? "suppliers" : "roofing companies"}</Link>}
            <span className="font-medium">Demo · sample data</span>
            {db.users.filter((u) => u.orgId === org.id).length > 1 && (
              <span className="flex flex-wrap items-center gap-1">
                View as:
                {db.users.filter((u) => u.orgId === org.id).map((u) => (
                  <form key={u.id} action={signInAs.bind(null, u.id)}>
                    <button className={`min-h-10 rounded-full px-3 font-medium ${u.id === user.id ? "bg-amber-900 text-white dark:bg-amber-300 dark:text-amber-900" : "bg-white ring-1 ring-amber-300 hover:bg-amber-100"}`} aria-pressed={u.id === user.id}>{["owner", "office", "manager"].includes(u.role) ? ROLE_LABEL[u.role] : `${u.name.split(" ")[0]} · ${ROLE_LABEL[u.role]}`}</button>
                  </form>
                ))}
              </span>
            )}
          </div>
        </div>
      )}
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-5">{children}</main>
      <ReminderPopup items={remindersNow(db, user, org)} userId={user.id} role={user.role} busyHrefs={keep.map((t) => t.href)} />
      <HardAlert tasks={hard} userId={user.id} role={user.role} />
      <Toast />
    </div>
  );
}
