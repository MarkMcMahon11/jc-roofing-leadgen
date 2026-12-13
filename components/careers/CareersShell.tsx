import Link from "next/link";
import { HardHat } from "lucide-react";
import { DemoSwitcher } from "../DemoSwitcher";
import { demoMode } from "@/lib/session";

/** Header + frame for people looking for roofing work (no login: their browser holds a private key). */
export async function CareersShell({ children, active, hasApplication }: { children: React.ReactNode; active?: "apply" | "me"; hasApplication?: boolean }) {
  const tab = (href: string, label: string, on: boolean) => (
    <Link href={href} aria-current={on ? "page" : undefined} className={`inline-flex min-h-10 items-center rounded-full px-3 text-sm font-semibold transition ${on ? "bg-white/20 text-white" : "text-white/80 hover:text-white"}`}>{label}</Link>
  );
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-white/10 text-white print:hidden" style={{ background: "linear-gradient(180deg, rgba(255,255,255,0.10), rgba(0,0,0,0.14)), var(--color-brand-dark)", boxShadow: "0 10px 30px -18px rgba(0,0,0,0.6)" }}>
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-4 py-2.5">
          <Link href="/careers" className="mr-auto flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25"><HardHat size={18} aria-hidden /></span>
            <span className="leading-tight"><b className="block">D&amp;G Roof Network</b><span className="hidden text-xs text-white/75 min-[420px]:block">Roofing careers in Dumfries &amp; Galloway</span></span>
          </Link>
          <nav className="flex items-center gap-1" aria-label="Careers">
            {tab("/careers", hasApplication ? "Roofing work" : "Apply", active === "apply")}
            {hasApplication && tab("/careers/me", "My application", active === "me")}
          </nav>
        </div>
      </header>
      {demoMode() && (
        <div className="border-b border-amber-200 bg-amber-50 text-xs text-amber-900 print:hidden">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-1.5">
            <DemoSwitcher current="careers" />
            <span className="font-semibold">Demo · sample applicants and companies. No texts or emails are sent.</span>
          </div>
        </div>
      )}
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-6">{children}</main>
      <footer className="mx-auto max-w-5xl px-4 pb-16 text-xs text-mute">
        <Link href="/legal" className="inline-flex min-h-10 items-center underline">Legal &amp; privacy</Link> · Free for people looking for work. Your mobile number is never shown unless you say so.
      </footer>
    </div>
  );
}
