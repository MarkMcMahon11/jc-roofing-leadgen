import type { Metadata } from "next";
import { getDb } from "@/lib/store";
import { TOWN_NAMES } from "@/lib/geo";
import { JOB_TYPES } from "@/lib/biz/marketplace";
import { findMe } from "@/lib/biz/homeowner";
import { HomeShell } from "@/components/HomeShell";
import { FindFlow } from "@/components/home/FindFlow";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Find a verified roofer — RoofLink D&G" };

export default async function Find() {
  const db = await getDb();
  const me = await findMe(db);
  const verified = db.orgs.filter((o) => o.kind === "roofer" && db.jobs.filter((j) => j.rooferId === o.id && j.status === "complete").length >= 3).length;
  const done = db.jobs.filter((j) => j.status === "complete").length;
  return (
    <HomeShell active="find">
      <section className="hero rise mb-5 px-5 py-6 sm:px-8 sm:py-8">
        <div className="relative z-[1] max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/75">Dumfries &amp; Galloway</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">A verified roofer, near you, soon</h1>
          <p className="mt-2 text-white/85">Every roofer here is proven by real work on RoofLink — finished jobs, guarantees and safety records — not by paying for a listing. Tell us what&apos;s wrong and we&apos;ll show who&apos;s nearest with a free crew.</p>
        </div>
        <ul className="relative z-[1] mt-4 flex flex-wrap gap-2 text-sm font-semibold">
          <li className="hero-chip rounded-full px-3 py-1.5">{verified} verified local roofers</li>
          <li className="hero-chip rounded-full px-3 py-1.5">{done.toLocaleString("en-GB")} jobs finished on RoofLink</li>
          <li className="hero-chip rounded-full px-3 py-1.5">Free for homeowners</li>
        </ul>
      </section>
      <FindFlow towns={TOWN_NAMES} jobTypes={JOB_TYPES} me={me ? { name: me.name, phone: me.phone, email: me.email, address: me.address, town: me.town } : null} />
    </HomeShell>
  );
}
