import type { Metadata } from "next";
import { getDb } from "@/lib/store";
import { TOWN_NAMES } from "@/lib/geo";
import { JOB_TYPES } from "@/lib/biz/marketplace";
import { findMe } from "@/lib/biz/homeowner";
import { HomeShell } from "@/components/HomeShell";
import { FindFlow } from "@/components/home/FindFlow";
import { HomeTracker } from "@/components/home/HomeTracker";
import { hasRoofer, homeLive } from "@/lib/biz/hometrack";
import { clock } from "@/lib/format";
import { insured } from "@/lib/biz/protections";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Find a verified roofer — D&G Roof Network" };

export default async function Find() {
  const db = await getDb();
  const me = await findMe(db);
  const now = clock();
  const verified = db.orgs.filter((o) => o.kind === "roofer" && insured(o, now) && db.jobs.filter((j) => j.rooferId === o.id && j.status === "complete").length >= 3).length;
  const done = db.jobs.filter((j) => j.status === "complete").length;
  const live = me ? await homeLive(db, me.id, now) : null;
  return (
    <HomeShell active="find">
      <FindFlow towns={TOWN_NAMES} jobTypes={JOB_TYPES} me={me ? { name: me.name, phone: me.phone, email: me.email, address: me.address, town: me.town } : null} hero={<>
        <div className="relative z-[1] max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/75">Dumfries &amp; Galloway</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">A verified roofer, near you, soon</h1>
          <p className="mt-2 text-white/85">Every roofer here is proven by real work on the D&amp;G Roof Network — finished jobs, guarantees and safety records — and we&apos;ve checked their public liability insurance. Nobody pays for a listing. Tell us what&apos;s wrong and we&apos;ll show who&apos;s nearest with a free crew.</p>
        </div>
        <ul className="relative z-[1] mt-4 flex flex-wrap gap-2 text-sm font-semibold">
          <li className="hero-chip rounded-full px-3 py-1.5">{verified} verified local roofers</li>
          <li className="hero-chip rounded-full px-3 py-1.5">{done.toLocaleString("en-GB")} jobs finished on the network</li>
          <li className="hero-chip rounded-full px-3 py-1.5">Free for homeowners</li>
        </ul>
      </>} />
      {/* Once a roofer accepts a request, the live map appears at the bottom of the front page */}
      {hasRoofer(live) && (
        <section className="surface map-pop mt-5 p-4 sm:p-5" aria-live="polite">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold"><span className="live-dot" aria-hidden />Your roofer — live</h2>
            <Link href="/me" className="ml-auto inline-flex min-h-10 items-center text-sm font-semibold text-brand">My requests →</Link>
          </div>
          <p className="-mt-2 mb-3 text-sm text-mute">Your roofer has accepted. Follow their crew and your materials here — it updates by itself.</p>
          <HomeTracker live={live} serverNow={now} />
        </section>
      )}
    </HomeShell>
  );
}
