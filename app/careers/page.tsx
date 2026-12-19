import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, MessageCircle, Send, ShieldCheck } from "lucide-react";
import { getDb } from "@/lib/store";
import { TOWN_NAMES } from "@/lib/geo";
import { clock } from "@/lib/format";
import { feedStats } from "@/lib/biz/recruit";
import { findApplicant } from "@/lib/biz/applicant";
import { CareersShell } from "@/components/careers/CareersShell";
import { ApplyForm } from "@/components/careers/ApplyForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Start in roofing: apprenticeships and roofing jobs in Dumfries & Galloway — D&G Roof Network",
  description: "One short application reaches every roofing company on the D&G Roof Network. Apprenticeships, labouring and skilled roofing work. Free, and your number stays private.",
};

const STEPS = [
  { icon: Send, title: "Apply once, in 3 minutes", text: "Tell us what you're after, add your CV and a few lines about you. A photo of a paper CV is fine." },
  { icon: ShieldCheck, title: "Every company sees it", text: "Your application goes on the network feed, and roofers near you get told straight away." },
  { icon: MessageCircle, title: "They message you", text: "Companies get in touch through here. We text you when they do. Your number stays private." },
];

export default async function Careers({ searchParams }: { searchParams: Promise<{ gone?: string }> }) {
  const db = await getDb();
  const me = await findApplicant(db);
  const s = feedStats(db, clock());
  const companies = db.orgs.filter((o) => o.kind === "roofer").length;
  const { gone } = await searchParams;
  return (
    <CareersShell active="apply" hasApplication={!!me}>
      <section className="hero rise px-5 py-6 sm:px-8 sm:py-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/75">Roofing careers · Dumfries &amp; Galloway</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">Get into roofing. One application, every local roofer.</h1>
          <p className="mt-2 text-white/85">Apprenticeships, labouring and skilled roofing work. Apply once and your application goes out to the roofing companies on the D&amp;G Roof Network. They message you here.</p>
        </div>
        <ul className="mt-4 flex flex-wrap gap-2 text-sm font-semibold">
          <li className="hero-chip rounded-full px-3 py-1.5">{companies} roofing compan{companies === 1 ? "y" : "ies"} on the network</li>
          {s.hired > 0 && <li className="hero-chip rounded-full px-3 py-1.5">{s.hired} {s.hired === 1 ? "person" : "people"} taken on through here</li>}
          <li className="hero-chip rounded-full px-3 py-1.5">Free · upload your CV</li>
        </ul>
        {!me && <a href="#apply" className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-6 font-semibold text-brand shadow-sm">Start my application <ArrowRight size={18} aria-hidden /></a>}
      </section>

      {gone && <p role="status" className="mt-4 rounded-xl bg-warn-tint px-4 py-3 text-sm font-medium text-warn">That link doesn&apos;t work any more. The application may have been deleted. You can apply again below.</p>}

      {me ? (
        <section className="surface mt-5 flex flex-wrap items-center gap-4 p-5">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold">You&apos;ve applied, {me.name.split(" ")[0]}</h2>
            <p className="text-sm text-mute">See who&apos;s interested, reply to messages, or change your application.</p>
          </div>
          <Link href="/careers/me" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-brand px-6 font-semibold text-white">Open my application <ArrowRight size={18} aria-hidden /></Link>
        </section>
      ) : (
        <>
          <ol className="mt-5 grid gap-3 sm:grid-cols-3">
            {STEPS.map((x, i) => (
              <li key={x.title} className="surface flex gap-3 p-4">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand"><x.icon size={20} /></span>
                <span><b className="block">{i + 1}. {x.title}</b><span className="text-sm text-mute">{x.text}</span></span>
              </li>
            ))}
          </ol>
          <section id="apply" className="mt-6 scroll-mt-24">
            <h2 className="mb-3 text-xl font-bold">Your application</h2>
            <ApplyForm towns={TOWN_NAMES} />
          </section>
        </>
      )}
    </CareersShell>
  );
}
