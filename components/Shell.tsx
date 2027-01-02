import Link from "next/link";
import { Bell, LogOut } from "lucide-react";
import { signInAs, signOut } from "@/lib/actions";
import { demoMode } from "@/lib/session";
import { currentDemo } from "@/lib/demo";
import { ROLE_LABEL, type Me } from "@/lib/auth";
import { NavLinks, SideRail } from "./NavLinks";
import { ThemeToggle } from "./ThemeToggle";
import { DemoSwitcher } from "./DemoSwitcher";
import { ReminderPopup } from "./ReminderPopup";
import { Toast } from "./Toast";
import { CompanyMark } from "./CompanyMark";
import { GuideCoach } from "./GuideCoach";
import { KeepPlace } from "./KeepPlace";
import { HardAlert } from "./HardAlert";
import { shellTasksNow } from "@/lib/urgent";
import { cookies } from "next/headers";
import { remindersNow } from "@/lib/reminders";
import type { Role } from "@/lib/types";

type Item = { href: string; label: string; roles?: Role[] };
type Group = { label: string; items: Item[] }; // first allowed item is where the section opens
const OO: Role[] = ["owner", "office"];
const STAFF: Role[] = ["office", "crew"]; // employees clock in; the owner sees everyone's hours and pay instead

const ROOFER_NAV: Group[] = [
  { label: "Dashboard", items: [{ href: "/r", label: "Dashboard" }] },
  { label: "Jobs", items: [{ href: "/r/jobs", label: "Jobs" }] },
  { label: "Enquiries", items: [{ href: "/r/enquiries", label: "Enquiries", roles: OO }, { href: "/r/quote-page", label: "Quote page", roles: OO }] },
  { label: "Schedule", items: [{ href: "/r/schedule", label: "Schedule" }] },
  { label: "Crew & time", items: [{ href: "/r/timesheets", label: "Hours & pay", roles: ["owner"] }, { href: "/r/clock", label: "Clock in", roles: STAFF }, { href: "/r/hours", label: "My hours", roles: STAFF }, { href: "/r/assign", label: "Crew", roles: OO }, { href: "/r/timesheets", label: "Timesheets", roles: ["office"] }, { href: "/r/team", label: "Team", roles: ["owner"] }] },
  { label: "Vans", items: [{ href: "/r/vans", label: "Vans", roles: OO }, { href: "/r/fines", label: "Fines", roles: OO }] },
  { label: "Materials", items: [{ href: "/r/find", label: "Find materials" }, { href: "/r/orders", label: "Orders" }, { href: "/r/deliveries", label: "Deliveries" }, { href: "/r/hire", label: "Hire", roles: ["owner"] }] },
  { label: "Money", items: [{ href: "/r/money", label: "Money", roles: ["owner"] }, { href: "/r/statements", label: "Supplier statements", roles: ["owner"] }, { href: "/r/profit", label: "Profit", roles: ["owner"] }, { href: "/r/spend", label: "Spend", roles: ["owner"] }, { href: "/r/costs", label: "Running costs", roles: ["owner"] }, { href: "/r/money/watch", label: "🛡️ Money watch", roles: ["owner"] }] }, // money is the owner's only
  { label: "Customers", items: [{ href: "/r/customers", label: "Customers", roles: OO }, { href: "/r/outbox", label: "Sent automatically", roles: ["owner"] } /* message bodies carry invoice amounts */] },
  { label: "Safety", items: [{ href: "/r/safety", label: "Safety" }, { href: "/r/insurance", label: "Insurance", roles: ["owner"] }] },
  { label: "Weather", items: [{ href: "/r/weather", label: "Weather map" }] },
  { label: "Messages", items: [{ href: "/r/inbox", label: "Messages", roles: OO }, { href: "/r/feed", label: "Network feed", roles: OO }] },
  { label: "Records", items: [{ href: "/r/records", label: "Records" }, { href: "/r/activity", label: "Activity", roles: OO }] },
  { label: "Ask Foreman", items: [{ href: "/r/foreman", label: "Ask Foreman" }] },
];
const SUPPLIER_NAV: Group[] = [
  { label: "Dashboard", items: [{ href: "/s", label: "Dashboard" }] },
  { label: "Orders", items: [{ href: "/s/orders", label: "Orders" }, { href: "/s/orders/new", label: "Phone order", roles: ["manager", "counter"] }] },
  { label: "Deliveries", items: [{ href: "/s/deliveries", label: "Deliveries" }] },
  { label: "Stock", items: [{ href: "/s/stock", label: "Yard stock" }, { href: "/s/reorder", label: "Reorder", roles: ["manager"] }, { href: "/s/import", label: "Import", roles: ["manager"] }] },
  { label: "Manufacturers", items: [{ href: "/s/manufacturers", label: "Manufacturers", roles: ["manager", "counter", "yard"] }] },
  { label: "Sales", items: [{ href: "/s/sales", label: "Sales", roles: ["manager"] }, { href: "/s/statements", label: "Statements", roles: ["manager"] }, { href: "/s/watch", label: "🛡️ Money watch", roles: ["manager"] }] },
  { label: "Messages", items: [{ href: "/s/inbox", label: "Messages", roles: ["manager", "counter"] }, { href: "/s/feed", label: "Network feed", roles: ["manager", "counter"] }] },
  { label: "Records", items: [{ href: "/s/records", label: "Records" }] },
  { label: "Ask Foreman", items: [{ href: "/s/foreman", label: "Ask Foreman" }] },
];
const ADMIN_NAV: Group[] = [
  { label: "Network", items: [{ href: "/admin", label: "Network" }, { href: "/admin/join", label: "Asking to join" }, { href: "/admin/protections", label: "🛡️ Protections" }, { href: "/admin/feed", label: "Network feed" }] },
  { label: "All activity", items: [{ href: "/admin/activity", label: "All activity" }] },
  { label: "All orders", items: [{ href: "/admin/orders", label: "All orders" }] },
  { label: "Records", items: [{ href: "/admin/records", label: "All records" }] },
];

export async function Shell({ me, children }: { me: Me; children: React.ReactNode }) {
  const { user, org, db } = me;
  const groups = (org.kind === "roofer" ? ROOFER_NAV : org.kind === "supplier" ? SUPPLIER_NAV : ADMIN_NAV)
    .map((g) => ({ label: g.label, subs: g.items.filter((i) => !i.roles || i.roles.includes(user.role)).map(({ href, label }) => ({ href, label })) }))
    .filter((g) => g.subs.length)
    .map((g) => ({ ...g, href: g.subs[0].href }));
  const unread = db.notifications.filter((n) => n.orgId === org.id && (!n.roles || n.roles.includes(user.role)) && (!n.userId || n.userId === user.id) && !n.readBy.includes(user.id)).length;
  // Pages this person left unfinished on this device (saved by KeepPlace) are always included
  const places = ((await cookies()).get(`rl_place_${user.id}`)?.value ?? "").split(",").filter((h) => h.startsWith("/")).slice(0, 6);
  const { keep, hard } = org.kind === "platform" ? { keep: [], hard: [] } : shellTasksNow(db, user, org, places);
  const base = org.kind === "roofer" ? "/r" : org.kind === "supplier" ? "/s" : "/admin";
  const demo = demoMode() ? await currentDemo() : null;
  return (
    <div className="has-rail min-h-dvh lg:pl-[88px]" style={{ "--co": org.kind === "platform" ? undefined : org.color, "--co2": org.accent ?? org.color } as React.CSSProperties}>
      <header className="glass-bar sticky top-0 z-30 border-b border-white/15 text-white print:hidden" style={{ "--bar": org.color } as React.CSSProperties}>
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <Link href={base} className="flex min-w-0 items-center gap-2.5">
            <CompanyMark org={org} onColor />
            <span className="min-w-0">
              <span className={`block truncate text-[15px] font-semibold leading-tight ${org.logo && org.logo.aspect >= 1.6 ? "max-sm:hidden" : ""}`}>{org.name}</span>{/* a wordmark logo already says the name on small phones */}
              <span className="block truncate text-xs text-white/90">{["owner", "office", "platform"].includes(user.role) ? ROLE_LABEL[user.role] : `${user.name} · ${ROLE_LABEL[user.role]}`}{/* roofer owner/office accounts have no personal name; supplier managers do (Healeys: Chris) */}</span>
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
        <NavLinks groups={groups} base={base} />
        {keep.length > 0 && <KeepPlace tasks={keep} userId={user.id} />}
      </header>
      {demoMode() && (
        <div className="border-b border-amber-200 bg-amber-50 text-xs text-amber-900 print:hidden">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5">
            <DemoSwitcher current={org.id} />
            {org.kind !== "platform" && demo !== "1" /* Demo 1 has one of each */ && <Link href={org.kind === "supplier" ? "/demo/suppliers" : "/demo/roofers"} className="inline-flex min-h-10 items-center font-semibold underline">← All {org.kind === "supplier" ? "suppliers" : "roofing companies"}</Link>}
            <span className="font-medium">Demo · sample data</span>
            {db.users.filter((u) => u.orgId === org.id).length > 1 && (
              <span className="flex flex-wrap items-center gap-1">
                View as:
                {db.users.filter((u) => u.orgId === org.id).map((u) => (
                  <form key={u.id} action={signInAs.bind(null, u.id)}>
                    <button className={`min-h-10 rounded-full px-3 font-medium ${u.id === user.id ? "bg-amber-900 text-white dark:bg-amber-300 dark:text-amber-900" : "bg-white ring-1 ring-amber-300 hover:bg-amber-100"}`} aria-pressed={u.id === user.id}>{["owner", "office"].includes(u.role) ? ROLE_LABEL[u.role] : `${u.name.split(" ")[0]} · ${ROLE_LABEL[u.role]}`}</button>
                  </form>
                ))}
              </span>
            )}
          </div>
        </div>
      )}
      <SideRail groups={groups} base={base} />
      <main className="app-frame mx-auto max-w-6xl px-4 pb-8 pt-5">{children}</main>
      <footer className="mx-auto flex max-w-6xl flex-wrap gap-x-4 px-4 pb-24 text-xs text-mute print:hidden">
        {org.kind === "roofer" && <Link href="/r/guide" className="inline-flex min-h-10 items-center underline">What&apos;s new</Link>}
        <Link href="/legal" className="inline-flex min-h-10 items-center underline">Legal &amp; privacy</Link>
        {(user.role === "owner" || user.role === "manager") && <Link href={`${base}/brand`} className="inline-flex min-h-10 items-center underline">Company logo</Link>}
      </footer>
      <ReminderPopup items={remindersNow(db, user, org)} userId={user.id} role={user.role} busyHrefs={keep.map((t) => t.href)} />
      <HardAlert tasks={hard} userId={user.id} role={user.role} />
      <GuideCoach who={user.id} />
      <Toast />
    </div>
  );
}
