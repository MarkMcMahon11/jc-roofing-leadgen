import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, Phone } from "lucide-react";
import { getDb } from "@/lib/store";
import { TOWN_NAMES } from "@/lib/geo";
import { demoMode } from "@/lib/session";
import { clock } from "@/lib/format";
import { inspectionDays, pageOf, takenSlots } from "@/lib/quotepage";
import { CompanyMark } from "@/components/CompanyMark";
import { QuoteWizard } from "@/components/quote/QuoteWizard";

export const dynamic = "force-dynamic";

const plain = (name: string) => name.replace(" (demo)", "");

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const org = (await getDb()).orgs.find((o) => o.id === id && o.kind === "roofer");
  return org ? { title: `Get your roof price in 2 minutes – ${plain(org.name)}`, description: `Instant roofing prices from ${plain(org.name)}, ${org.town}. Book a free inspection online.` } : { title: "Quote page" };
}

/** A roofer's own public instant-quote page: their colours and prices, leads straight into their Enquiries. */
export default async function QuotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await getDb();
  const org = db.orgs.find((o) => o.id === id && o.kind === "roofer");
  if (!org) notFound();
  const p = pageOf(org);
  const name = plain(org.name);
  const now = clock();
  const jobsDone = db.jobs.filter((j) => j.rooferId === org.id && j.status === "complete").length;
  const verified = jobsDone >= 3; // the same test Find a verified roofer uses — never claimed otherwise
  const tel = `tel:${org.phone.replace(/[^\d+]/g, "")}`;
  return (
    <div className="brand-scope min-h-screen" style={{ "--brand-raw": org.color } as React.CSSProperties}>
      <header className="sticky top-0 z-30 border-b border-edge bg-card/95 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-2 px-4 py-2">
          <span className="mr-auto flex min-w-0 items-center gap-2.5">
            <CompanyMark org={org} height={40} />
            {!org.logo && <b className="truncate">{name}</b>}
          </span>
          {org.phone && <a href={tel} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-ink/60 px-3.5 text-[0.8125rem] font-semibold"><Phone size={14} aria-hidden />Call {org.phone}</a>}
        </div>
      </header>
      {demoMode() && (
        <div className="border-b border-amber-200 bg-amber-50 text-xs text-amber-900">
          <p className="mx-auto max-w-lg px-4 py-1.5"><b>Demo</b> · this is {name}&apos;s quote page inside D&amp;G Roof Network OS. Prices are real settings; texts and emails are queued, not sent.</p>
        </div>
      )}
      <main className="mx-auto w-full max-w-lg px-4 pb-6 pt-5">
        {p.on ? (
          <>
            {verified && (
              <p className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-ink/80">
                <span className="inline-flex items-center gap-1 rounded-full bg-good-tint px-2 py-0.5 font-semibold text-good"><BadgeCheck size={14} aria-hidden />Verified on the D&amp;G Roof Network</span>
                <span>{jobsDone} jobs finished and signed off</span>
              </p>
            )}
            <QuoteWizard cfg={{
              rooferId: org.id, name, short: org.short, phone: org.phone, towns: TOWN_NAMES, paused: !!p.paused, areas: p.areas,
              materials: p.materials.map(({ id, label, blurb, colours, kind }) => ({ id, label, blurb, colours, kind })),
              days: inspectionDays(now), taken: takenSlots(db.serviceRequests, org.id, now),
            }} />
          </>
        ) : (
          <div className="rounded-2xl border border-edge bg-card p-5">
            <h1 className="text-xl font-bold">{name} isn&apos;t giving online prices right now</h1>
            <p className="mt-1 text-mute">{org.phone ? <>Give them a call on <a href={tel} className="font-semibold text-brand underline">{org.phone}</a>, or find</> : "Find"} another verified local roofer.</p>
            <Link href="/find" className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white">Find a verified roofer</Link>
          </div>
        )}
      </main>
      <footer className="mx-auto w-full max-w-lg px-4 pb-8">
        <div className="border-t border-edge pt-3 text-center text-xs leading-relaxed text-mute">
          {name} · {org.town}<br />
          Your details are only used for this enquiry. <Link href="/legal" className="inline-block px-1 py-2.5 underline">Privacy</Link> · Runs on <Link href="/find" className="underline">D&amp;G Roof Network OS</Link>
        </div>
      </footer>
    </div>
  );
}
