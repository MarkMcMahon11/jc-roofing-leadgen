import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";
import { DemoSwitcher } from "./DemoSwitcher";
import { demoMode } from "@/lib/session";
import { getDb } from "@/lib/store";
import { findMe } from "@/lib/biz/homeowner";
import { homeEvents, homeLive } from "@/lib/biz/hometrack";
import { clock } from "@/lib/format";
import { homeParty, roofersForHome, unreadTotal } from "@/lib/biz/inbox";
import { HomeNotices } from "./home/HomeNotices";
import { GuideCoach } from "./GuideCoach";

/** Header + frame for the homeowner side ("Find a verified roofer"). */
export async function HomeShell({ children, active }: { children: React.ReactNode; active?: "find" | "me" | "messages" }) {
  // Pop-up updates for the homeowner on this device (roofer accepted, materials, crew on the way…)
  const db = await getDb();
  const me = await findMe(db);
  const events = me ? homeEvents(db, me.id, await homeLive(db, me.id, clock())) : [];
  const canMessage = !!me && roofersForHome(db, me.id).length > 0;
  const unread = me ? unreadTotal(db, homeParty(me.id)) : 0;
  const tab = (href: string, label: string, on: boolean) => (
    <Link href={href} aria-current={on ? "page" : undefined} className={`inline-flex min-h-10 items-center rounded-full px-3 text-sm font-semibold transition ${on ? "bg-white/20 text-white" : "text-white/80 hover:text-white"}`}>{label}</Link>
  );
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-white/10 text-white print:hidden" style={{ background: "linear-gradient(180deg, rgba(255,255,255,0.10), rgba(0,0,0,0.14)), var(--color-brand-dark)", boxShadow: "0 10px 30px -18px rgba(0,0,0,0.6)" }}>
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-4 py-2.5">
          <Link href="/find" className="mr-auto flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25"><ShieldCheck size={18} aria-hidden /></span>
            <span className="leading-tight"><b className="block">D&amp;G Roof Network</b><span className="text-xs text-white/75">Verified roofers in Dumfries &amp; Galloway</span></span>
          </Link>
          <nav className="flex items-center gap-1" aria-label="Homeowner">
            {tab("/find", "Find a roofer", active === "find")}
            {tab("/me", "My roof", active === "me")}
            {canMessage && tab("/me/messages", unread ? `Messages (${unread})` : "Messages", active === "messages")}
          </nav>
          <ThemeToggle />
        </div>
      </header>
      <div className="border-b border-amber-200 bg-amber-50 text-xs text-amber-900 print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-1.5">
          {demoMode() && <DemoSwitcher current="home" />}
          <span className="font-semibold">Demo · sample roofers and data — no real requests are sent yet</span>
        </div>
      </div>
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-6">{children}</main>
      {me && <HomeNotices events={events} homeownerId={me.id} />}
      <GuideCoach bottom="bottom-4" who={me?.id} />
      <footer className="mx-auto max-w-5xl px-4 pb-24 text-xs text-mute">
        <Link href="/legal" className="inline-flex min-h-10 items-center underline">Privacy protected · Legal &amp; privacy</Link> · Roofers are listed for their record of finished work on the D&amp;G Roof Network — never because they paid. · <Link href="/careers" className="inline-flex min-h-10 items-center underline">Looking for roofing work? Apply</Link>
      </footer>
    </div>
  );
}
