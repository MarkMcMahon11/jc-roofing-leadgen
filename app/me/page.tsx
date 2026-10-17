import Link from "next/link";
import type { Metadata } from "next";
import { ChevronRight } from "lucide-react";
import { getDb } from "@/lib/store";
import { TOWN_NAMES } from "@/lib/geo";
import { jobTypeLabel, statusOf } from "@/lib/biz/marketplace";
import { findMe } from "@/lib/biz/homeowner";
import { HomeShell } from "@/components/HomeShell";
import { DeleteMe, ProfileForm } from "@/components/home/ProfileForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My RoofLink", robots: { index: false } };

const STATUS = { open: ["Waiting for replies", "bg-warn-tint text-warn"], accepted: ["Roofer booked", "bg-good-tint text-good"], cancelled: ["Cancelled", "bg-slate-100 text-slate-700"], expired: ["No roofer available", "bg-bad-tint text-bad"] } as const;

/** The homeowner's own page: their details, every request and where it's got to. No login yet — this browser holds the key. */
export default async function Me() {
  const db = await getDb();
  const me = await findMe(db);
  if (!me) {
    return (
      <HomeShell active="me">
        <section className="surface rise mx-auto max-w-xl p-6 text-center">
          <h1 className="text-2xl font-bold">My RoofLink</h1>
          <p className="mt-2 text-mute">Your requests and details appear here after you ask for a roofer on this device. Sign-in from any device is coming soon.</p>
          <Link href="/find" className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-brand px-5 font-semibold text-white">Find a verified roofer</Link>
        </section>
      </HomeShell>
    );
  }
  const reqs = db.serviceRequests.filter((r) => r.homeownerId === me.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <HomeShell active="me">
      <section className="hero rise mb-5 px-5 py-6 sm:px-8">
        <div className="relative z-[1]">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/75">My RoofLink</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">Hello, {me.name.split(" ")[0]}</h1>
          <p className="mt-1 text-white/85">{me.address}, {me.town}</p>
        </div>
        <ul className="relative z-[1] mt-4 flex flex-wrap gap-2 text-sm font-semibold">
          <li className="hero-chip rounded-full px-3 py-1.5">{reqs.length} request{reqs.length === 1 ? "" : "s"}</li>
          <li className="hero-chip rounded-full px-3 py-1.5">{reqs.filter((r) => r.status === "accepted").length} roofer{reqs.filter((r) => r.status === "accepted").length === 1 ? "" : "s"} booked</li>
          <li><Link href="/find" className="hero-chip inline-flex min-h-11 items-center rounded-full px-4">+ New request</Link></li>
        </ul>
      </section>
      <section className="surface rise mb-5 p-4 sm:p-5" style={{ "--i": 1 } as React.CSSProperties}>
        <h2 className="text-lg font-bold">My requests</h2>
        {reqs.length ? (
          <ul className="mt-2 divide-y divide-edge/60">
            {reqs.map((r) => {
              const [label, tone] = STATUS[statusOf(r, Date.now())];
              const accepted = r.offers.filter((o) => o.status === "accepted").map((o) => db.orgs.find((x) => x.id === o.rooferId)?.short).filter(Boolean);
              return (
                <li key={r.id}>
                  <Link href={`/find/r/${r.token}`} className="group flex flex-wrap items-center gap-3 py-3">
                    <span className="min-w-0 flex-1 basis-56">
                      {r.kind === "emergency" && <span className="mr-1.5 rounded-full bg-bad-tint px-2 py-0.5 text-xs font-bold text-bad">Emergency</span>}<b>{jobTypeLabel(r.jobType)}</b> <span className="text-mute">· {new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" })}</span>
                      <span className="block truncate text-sm text-mute">{accepted.length ? `Booked: ${accepted.join(", ")}` : r.timeline.at(-1)?.text}</span>
                    </span>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${tone}`}>{label}</span>
                    <ChevronRight size={18} aria-hidden className="text-mute transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : <p className="mt-2 text-sm text-mute">No requests yet.</p>}
      </section>
      <section className="surface rise mb-5 p-4 sm:p-5" style={{ "--i": 2 } as React.CSSProperties}>
        <h2 className="mb-3 text-lg font-bold">My details</h2>
        <ProfileForm towns={TOWN_NAMES} initial={{ name: me.name, phone: me.phone, email: me.email, address: me.address, town: me.town, marketing: !!me.marketing }} />
      </section>
      <section className="surface rise p-4 sm:p-5" style={{ "--i": 3 } as React.CSSProperties}>
        <h2 className="text-lg font-bold">My data</h2>
        <p className="mt-1 text-sm text-mute">Your details are only shared with the roofers you choose. Deleting removes your profile and requests from RoofLink; a roofer who already accepted a job keeps your contact details in their own customer records to do the work — ask them directly if you want those removed.</p>
        <div className="mt-3"><DeleteMe /></div>
      </section>
    </HomeShell>
  );
}
