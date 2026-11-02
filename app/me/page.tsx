import Link from "next/link";
import type { Metadata } from "next";
import { ChevronRight } from "lucide-react";
import { getDb } from "@/lib/store";
import { clock } from "@/lib/format";
import { TOWN_NAMES } from "@/lib/geo";
import { jobTypeLabel, statusOf } from "@/lib/biz/marketplace";
import { homeJobs } from "@/lib/biz/homechoices";
import { Factory, ShieldCheck, Truck } from "lucide-react";
import { findMe } from "@/lib/biz/homeowner";
import { HomeShell } from "@/components/HomeShell";
import { DeleteMe, ProfileForm } from "@/components/home/ProfileForm";
import { hasRoofer, homeLive, projectSteps, rooferPhases } from "@/lib/biz/hometrack";
import { RooferLiveStatus } from "@/components/home/RooferLiveStatus";
import { ProjectBar } from "@/components/home/ProjectBar";
import { HomeTracker } from "@/components/home/HomeTracker";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My roof · D&G Roof Network", robots: { index: false } };

const STATUS = { open: ["Waiting for replies", "bg-warn-tint text-warn"], accepted: ["Roofer booked", "bg-good-tint text-good"], cancelled: ["Cancelled", "bg-slate-100 text-slate-700"], expired: ["No roofer available", "bg-bad-tint text-bad"] } as const;

/** The homeowner's own page: their details, every request and where it's got to. No login yet — this browser holds the key. */
export default async function Me() {
  const db = await getDb();
  const me = await findMe(db);
  if (!me) {
    return (
      <HomeShell active="me">
        <section className="surface rise mx-auto max-w-xl p-6 text-center">
          <h1 className="text-2xl font-bold">My roof</h1>
          <p className="mt-2 text-mute">Your requests and details appear here after you ask for a roofer on this device. Sign-in from any device is coming soon.</p>
          <Link href="/find" className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-brand px-5 font-semibold text-white">Find a verified roofer</Link>
        </section>
      </HomeShell>
    );
  }
  const reqs = db.serviceRequests.filter((r) => r.homeownerId === me.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const jobs = homeJobs(db, me.id);
  const now = clock();
  const live = await homeLive(db, me.id, now);
  const JOB_STATUS: Record<string, [string, string]> = { quoted: ["Survey / quote", "bg-slate-100 text-slate-700"], booked: ["Booked", "bg-blue-50 text-blue-800"], in_progress: ["Work in progress", "bg-warn-tint text-warn"], complete: ["Finished", "bg-good-tint text-good"] };
  const day = (d?: string) => (d ? new Date(d.length === 10 ? `${d}T12:00:00Z` : d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" }) : "");
  return (
    <HomeShell active="me">
      <section className="hero rise mb-5 px-5 py-6 sm:px-8">
        <div className="relative z-[1]">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/75">My roof</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">Hello, {me.name.split(" ")[0]}</h1>
          <p className="mt-1 text-white/85">{me.address}, {me.town}</p>
        </div>
        <ul className="relative z-[1] mt-4 flex flex-wrap gap-2 text-sm font-semibold">
          <li className="hero-chip rounded-full px-3 py-1.5">{reqs.length} request{reqs.length === 1 ? "" : "s"}</li>
          <li className="hero-chip rounded-full px-3 py-1.5">{reqs.filter((r) => r.status === "accepted").length} roofer{reqs.filter((r) => r.status === "accepted").length === 1 ? "" : "s"} booked</li>
          <li><Link href="/find" className="hero-chip inline-flex min-h-11 items-center rounded-full px-4">+ New request</Link></li>
        </ul>
      </section>
      {hasRoofer(live) && (
        <section className="surface rise mb-5 p-4 sm:p-5" style={{ "--i": 1 } as React.CSSProperties}>
          <h2 className="flex items-center gap-2 text-lg font-bold"><span className="live-dot" aria-hidden />Live — who&apos;s on the way</h2>
          <p className="mb-3 mt-0.5 text-sm text-mute">Your roofing crew and material deliveries heading to your home. Updates by itself.</p>
          <HomeTracker live={live} serverNow={now} />
        </section>
      )}
      <section className="surface rise mb-5 p-4 sm:p-5" style={{ "--i": 1 } as React.CSSProperties}>
        <h2 className="text-lg font-bold">My requests</h2>
        {reqs.length ? (
          <ul className="mt-2 divide-y divide-edge/60">
            {reqs.map((r) => {
              const st = statusOf(r, now);
              const quotes = r.kind === "quote" ? r.offers.filter((o) => o.quote && o.status === "accepted").length : 0;
              const chosen = r.offers.find((o) => o.outcome === "chosen");
              const [label, tone] = r.kind === "quote" && st === "accepted" ? (chosen ? ["Roofer chosen", "bg-good-tint text-good"] : quotes ? [`${quotes} quote${quotes === 1 ? "" : "s"} — choose`, "bg-warn-tint text-warn"] : ["Quotes coming", "bg-warn-tint text-warn"]) : STATUS[st];
              const accepted = (chosen ? [chosen] : r.offers.filter((o) => o.status === "accepted")).map((o) => db.orgs.find((x) => x.id === o.rooferId)?.short).filter(Boolean);
              return (
                <li key={r.id}>
                  <Link href={`/find/r/${r.token}`} className="group flex flex-wrap items-center gap-3 py-3">
                    <span className="min-w-0 flex-1 basis-56">
                      {r.kind === "emergency" && <span className="mr-1.5 rounded-full bg-bad-tint px-2 py-0.5 text-xs font-bold text-bad">Emergency</span>}<b>{jobTypeLabel(r.jobType)}</b> <span className="text-mute">· {new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" })}</span>
                      <span className="block truncate text-sm text-mute">{chosen ? `Chosen: ${accepted[0]}` : r.kind === "quote" && accepted.length ? `Quoting: ${accepted.join(", ")}` : accepted.length ? `Booked: ${accepted.join(", ")}` : r.timeline.at(-1)?.text}</span>
                    </span>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${tone}`}>{label}</span>
                    <ChevronRight size={18} aria-hidden className="text-mute transition-transform group-hover:translate-x-0.5" />
                  </Link>
                  {(() => { const lead = r.offers.find((o) => o.outcome === "chosen") ?? (r.kind === "emergency" ? r.offers.find((o) => o.status === "accepted") : undefined); const ph = lead ? rooferPhases(db, r, lead, live) : []; return ph.length ? <div className="-mt-1 pb-2"><RooferLiveStatus phases={ph} serverNow={now} /></div> : null; })()}
                  <div className="pb-3"><ProjectBar steps={projectSteps(db, r, now, live)} stopped={st === "cancelled" ? "Cancelled" : st === "expired" ? "No roofer could take it — search again" : undefined} /></div>
                </li>
              );
            })}
          </ul>
        ) : <p className="mt-2 text-sm text-mute">No requests yet.</p>}
      </section>
      <section className="surface rise mb-5 p-4 sm:p-5" style={{ "--i": 2 } as React.CSSProperties}>
        <h2 className="text-lg font-bold">Job history</h2>
        <p className="mt-0.5 text-sm text-mute">Every job a D&amp;G Roof Network roofer has done at your home, and where each material came from.</p>
        {jobs.length ? (
          <ul className="mt-3 space-y-3">
            {jobs.map((j) => {
              const [label, tone] = JOB_STATUS[j.status] ?? [j.status, "bg-slate-100 text-slate-700"];
              return (
                <li key={j.jobId} className="rounded-2xl border border-edge p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-xl text-xs font-bold text-white" style={{ background: j.color }}>{j.roofer.slice(0, 2).toUpperCase()}</span>
                    <span className="min-w-0 flex-1 basis-40"><b className="whitespace-nowrap">{j.title}</b> <span className="text-mute">· {j.roofer} · <span className="whitespace-nowrap">{j.ref}</span></span><span className="block text-xs text-mute">{j.completedAt ? `Finished ${day(j.completedAt)}` : j.startDate ? `Starts ${day(j.startDate)}` : "Date to be agreed"}</span></span>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${tone}`}>{label}</span>
                  </div>
                  {j.guaranteeYears && <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-good"><ShieldCheck size={15} aria-hidden />{j.guaranteeYears}-year guarantee</p>}
                  {j.materials.length > 0 ? (
                    <ul className="mt-2 space-y-1.5 text-sm">
                      {j.materials.map((m, i) => (
                        <li key={i} className="rounded-xl bg-brand-tint/40 px-3 py-2">
                          <b className="tabular">{m.qty.toLocaleString("en-GB")}</b> {m.name}
                          <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-mute">
                            <span className="inline-flex items-center gap-1"><Truck size={13} aria-hidden className="shrink-0" />from {m.supplier}, {m.supplierTown}{m.status === "delivered" || m.status === "collected" ? ` · delivered ${day(m.at)}` : " · on its way"}</span>
                            {m.maker && <span className="inline-flex items-center gap-1"><Factory size={13} aria-hidden className="shrink-0" />made by {m.maker}{m.origin ? ` — ${m.origin}` : ""}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-2 text-sm text-mute">No materials ordered for this job yet.</p>}
                  <div className="mt-2 flex flex-wrap gap-2 text-sm">
                    {j.requestToken && j.status !== "complete" && <Link href={`/find/r/${j.requestToken}/materials`} className="inline-flex min-h-10 items-center rounded-xl border border-edge px-3 font-semibold">Choose materials</Link>}
                    {j.reportToken && <Link href={`/report/${j.reportToken}`} className="inline-flex min-h-10 items-center rounded-xl border border-edge px-3 font-semibold">Job report &amp; guarantee</Link>}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <p className="mt-3 text-sm text-mute">Once a roofer accepts one of your requests, the job — and every material delivered to your home — appears here.</p>}
      </section>

      <section className="surface rise mb-5 p-4 sm:p-5" style={{ "--i": 3 } as React.CSSProperties}>
        <h2 className="mb-3 text-lg font-bold">My details</h2>
        <ProfileForm towns={TOWN_NAMES} initial={{ name: me.name, phone: me.phone, email: me.email, address: me.address, town: me.town, marketing: !!me.marketing }} />
      </section>
      <section className="surface rise p-4 sm:p-5" style={{ "--i": 4 } as React.CSSProperties}>
        <h2 className="text-lg font-bold">My data</h2>
        <p className="mt-1 text-sm text-mute">Your details are only shared with the roofers you choose. Deleting removes your profile and requests from D&amp;G Roof Network; a roofer who already accepted a job keeps your contact details in their own customer records to do the work — ask them directly if you want those removed.</p>
        <div className="mt-3"><DeleteMe /></div>
      </section>
    </HomeShell>
  );
}
