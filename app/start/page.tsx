import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, ClipboardCheck, HardHat, Hammer, KeyRound, MessageSquareText, Package, Users } from "lucide-react";
import { getDb } from "@/lib/store";
import { demoMode } from "@/lib/session";
import { DemoSwitcher } from "@/components/DemoSwitcher";
import { JoinForm } from "@/components/join/JoinForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Put your roofing company on RoofBridge",
  description: "Your own instant-quote page, materials ordered straight from your supplier, and jobs, crew, timesheets and invoices in one app. Going nationwide region by region, starting in Dumfries & Galloway.",
};

const WHAT = [
  { icon: MessageSquareText, title: "Your own instant-quote page", text: "Customers get a price from your own prices and book a free inspection. New-roof and solar customers can watch the job go on in 3D." },
  { icon: Package, title: "Order straight from your supplier", text: "Orders go into their system, you approve any swaps, and you see when the delivery is on its way." },
  { icon: Hammer, title: "Run the jobs", text: "Jobs and schedule, crew clock-in on site, timesheets, RAMS, vans, invoices and payment reminders." },
  { icon: Users, title: "Find people", text: "People looking for roofing work apply once, and you can message them from the network feed." },
];
const STEPS = [
  { icon: ClipboardCheck, title: "Tell us about your company", text: "Two minutes, below." },
  { icon: HardHat, title: "We check it", text: "Only real roofing companies go on the network, so homeowners can trust every roofer on it." },
  { icon: KeyRound, title: "Sign in with your mobile", text: "We text you when you're on. A short list on your home screen gets you set up." },
];

export default async function Start() {
  const db = await getDb();
  const suppliers = db.orgs.filter((o) => o.kind === "supplier").map((o) => ({ id: o.id, name: o.name.replace(/ \(demo\)$/, ""), town: o.town }));
  const roofers = db.orgs.filter((o) => o.kind === "roofer").length;
  const demo = demoMode();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-white/10 text-white" style={{ background: "linear-gradient(180deg, rgba(255,255,255,0.10), rgba(0,0,0,0.14)), var(--color-brand-dark)" }}>
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2.5">
          <Link href="/" className="mr-auto flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25"><HardHat size={18} aria-hidden /></span>
            <span className="leading-tight"><b className="block">RoofBridge</b><span className="hidden text-xs text-white/75 min-[420px]:block">For roofing companies</span></span>
          </Link>
          <Link href="/login" className="inline-flex min-h-10 items-center rounded-full px-3 text-sm font-semibold text-white/90 hover:text-white">Sign in</Link>
        </div>
      </header>
      {demo && (
        <div className="border-b border-amber-200 bg-amber-50 text-xs text-amber-900">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-1.5">
            <DemoSwitcher current="home" />
            <span className="font-semibold">Demo · nothing is texted or emailed.</span>
          </div>
        </div>
      )}
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-6">
        <section className="hero rise px-5 py-6 sm:px-8 sm:py-8">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/75">For roofing companies · Now in Dumfries &amp; Galloway</p>
          <h1 className="mt-1 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">Put your roofing company on RoofBridge</h1>
          <p className="mt-2 max-w-2xl text-white/85">Quotes, materials, jobs and crew in one app, connected to your supplier and to homeowners looking for a roofer. RoofBridge is going nationwide, one region at a time: Dumfries &amp; Galloway is the first.</p>
          <ul className="mt-4 flex flex-wrap gap-2 text-sm font-semibold">
            <li className="hero-chip rounded-full px-3 py-1.5">{roofers} roofing compan{roofers === 1 ? "y" : "ies"} on the network</li>
            {suppliers.length > 0 && <li className="hero-chip rounded-full px-3 py-1.5">{suppliers.length} supplier{suppliers.length === 1 ? "" : "s"}</li>}
          </ul>
          <a href="#join" className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-6 font-semibold text-brand shadow-sm">Ask to join <ArrowRight size={18} aria-hidden /></a>
        </section>

        <h2 className="mt-7 text-xl font-bold">What you get</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {WHAT.map((x) => (
            <li key={x.title} className="surface flex gap-3 p-4">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand"><x.icon size={20} /></span>
              <span><b className="block">{x.title}</b><span className="text-sm text-mute">{x.text}</span></span>
            </li>
          ))}
        </ul>

        <h2 className="mt-7 text-xl font-bold">How joining works</h2>
        <ol className="mt-3 grid gap-3 sm:grid-cols-3">
          {STEPS.map((x, i) => (
            <li key={x.title} className="surface flex gap-3 p-4">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand"><x.icon size={20} /></span>
              <span><b className="block">{i + 1}. {x.title}</b><span className="text-sm text-mute">{x.text}</span></span>
            </li>
          ))}
        </ol>

        <section id="join" className="mt-7 scroll-mt-24">
          <h2 className="mb-3 text-xl font-bold">Ask to join</h2>
          <JoinForm suppliers={suppliers} demo={demo} />
        </section>
      </main>
      <footer className="mx-auto max-w-5xl px-4 pb-16 text-xs text-mute">
        <Link href="/legal" className="inline-flex min-h-10 items-center underline">Legal &amp; privacy</Link> · Already on the network? <Link href="/login" className="underline">Sign in</Link>
      </footer>
    </div>
  );
}
