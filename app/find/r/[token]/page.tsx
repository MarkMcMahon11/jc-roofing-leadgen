import { CompanyMark } from "@/components/CompanyMark";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { CheckCircle2, Circle, Clock, Phone, XCircle } from "lucide-react";
import { getDb } from "@/lib/store";
import { clock } from "@/lib/format";
import { jobTypeLabel, statusOf } from "@/lib/biz/marketplace";
import { CHOICE_GROUPS, groupsForJob } from "@/lib/biz/homechoices";
import { findMe } from "@/lib/biz/homeowner";
import { HomeShell } from "@/components/HomeShell";
import { AutoRefresh, CancelRequest } from "@/components/home/RequestControls";
import { hasRoofer, homeLive, projectSteps, rooferPhases } from "@/lib/biz/hometrack";
import { RooferLiveStatus } from "@/components/home/RooferLiveStatus";
import { ProjectBar } from "@/components/home/ProjectBar";
import { HomeTracker } from "@/components/home/HomeTracker";
import { QuoteCompare } from "@/components/home/QuoteCompare";
import { MadeSafeAnswer } from "@/components/home/MadeSafeCard";
import { compareQuotes } from "@/lib/biz/quotes";
import { RequestPhotos } from "@/components/home/RequestPhotos";
import { AddMorePhotos } from "@/components/home/PhotoPicker";
import { MAX_REQUEST_PHOTOS } from "@/lib/biz/marketplace";
import { InspectionPicker } from "@/components/quote/InspectionPicker";
import { inspectionDays, takenSlots } from "@/lib/quotepage";
import { RoofBuilder } from "@/components/roof3d/RoofBuilder";
import { lookFromDetails } from "@/lib/roof3d";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your roofing request — D&G Roof Network", robots: { index: false } };

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

/** Private tracking page (the link is the key): where the request has got to and who's coming. */
export default async function Track({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ saved?: string; photos?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const saved = sp.saved === "1";
  const photosFailed = Number(sp.photos) || 0;
  const db = await getDb();
  const req = db.serviceRequests.find((r) => r.token === token);
  if (!req || req.homeownerId === "deleted") notFound();
  const me = await findMe(db);
  const mine = !!me && me.id === req.homeownerId;
  const accepted = req.offers.filter((o) => o.status === "accepted");
  const now = clock();
  const status = statusOf(req, now);
  const live = mine && accepted.length ? await homeLive(db, req.homeownerId, now, req.id) : null;
  const cmp = req.kind === "quote" ? compareQuotes(db, req, now) : null;
  const chosenBy = req.offers.find((o) => o.outcome === "chosen");
  const quoteHead = cmp && (chosenBy ? `You chose ${db.orgs.find((o) => o.id === chosenBy.rooferId)?.short ?? "your roofer"}` : cmp.cards.length ? `${cmp.cards.length} quote${cmp.cards.length === 1 ? "" : "s"} in — compare and choose` : accepted.length ? "Your roofers are preparing quotes" : null);
  const eJob = req.kind === "emergency" ? db.jobs.find((j) => j.id === req.offers.find((o) => o.status === "accepted")?.jobId) : undefined;
  const co = eJob?.callout;
  const emHead = !co?.arrivedAt ? null : co.homeownerIssue ? "Your roofer is coming back to sort it" : co.madeSafeAt ? (co.followUp ? "Made safe — permanent repair to follow" : "Your roof has been made safe") : "The crew is with you";
  const head = emHead ?? (quoteHead && status !== "cancelled" ? quoteHead : null) ?? (status === "cancelled" ? "Request cancelled" : status === "expired" ? (req.offers.some((o) => o.status === "sent") ? "No roofer replied in time" : "None of the chosen roofers could take it")
    : accepted.length ? (req.kind === "emergency" ? "A roofer is on the way" : `${accepted.length} survey${accepted.length === 1 ? "" : "s"} booked`) : "Waiting for the roofers to reply");
  // From a roofer's own quote page: the price they were shown, and the free inspection they can book themselves
  const pageRoofer = req.source === "page" ? db.orgs.find((o) => o.id === req.offers[0]?.rooferId) : undefined;
  const canBook = mine && !!pageRoofer && status === "open" && req.offers[0]?.status === "sent" && !req.estimate?.waitlist;
  const visit = req.offers[0]?.visitAt;
  const pageHead = !pageRoofer ? null
    : status === "open" && !accepted.length ? (req.estimate?.waitlist ? `You're on ${pageRoofer.short}'s waiting list` : "Your price is ready — book your free inspection")
    : status === "accepted" && visit && !cmp?.cards.length && !chosenBy ? `Free inspection booked: ${when(visit)}` : null;
  const est = req.estimate;
  const gbp = (n: number) => `£${n.toLocaleString("en-GB")}`;
  return (
    <HomeShell>
      {status === "open" && <AutoRefresh />}
      <section className={`surface rise mb-5 p-5 ${req.kind === "emergency" ? "border-red-300/60" : ""}`}>
        <p className={`text-xs font-bold uppercase tracking-[0.12em] ${req.kind === "emergency" ? "text-bad" : "text-brand"}`}>{req.kind === "emergency" ? "Emergency" : "Quote request"} · {jobTypeLabel(req.jobType)} · {req.town}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{pageHead ?? head}</h1>
        {mine ? <p className="mt-1 text-sm text-mute">{req.address}{req.description ? ` — “${req.description}”` : ""}</p> : <p className="mt-1 text-sm text-mute">Address and details are only shown on the device that sent this request.</p>}
        {status === "open" && !accepted.length && <p className="mt-2 inline-flex items-center gap-2 text-sm font-semibold"><span className="live-dot" aria-hidden />This page updates by itself.</p>}
        <div className="mt-4"><ProjectBar steps={projectSteps(db, req, now, live).map((x) => (mine ? x : { ...x, at: undefined }))} stopped={status === "cancelled" ? "Cancelled" : status === "expired" ? "No roofer could take it — search again" : undefined} /></div>
      </section>
      {mine && req.kind === "emergency" && (() => {
        const off = req.offers.find((o) => o.status === "accepted");
        const job = off?.jobId ? db.jobs.find((j) => j.id === off.jobId) : undefined;
        const co = job?.callout;
        const roofer = db.orgs.find((o) => o.id === off?.rooferId);
        if (!job || !co?.arrivedAt) return null;
        const pics = job.photos.filter((p) => Date.parse(p.at) >= Date.parse(co.arrivedAt!) - 3_600_000);
        return (
          <section className="surface rise mb-5 p-4 sm:p-5" style={{ borderColor: co.homeownerIssue ? "#f87171" : undefined }}>
            {!co.madeSafeAt ? (
              <><h2 className="text-lg font-bold">👷 The crew is with you</h2><p className="mt-1 text-sm text-mute">{roofer?.short} arrived at {when(co.arrivedAt)}. You&apos;ll see here as soon as it&apos;s made safe.</p></>
            ) : co.homeownerIssue ? (
              <><h2 className="text-lg font-bold">⚠️ You told {roofer?.short} it&apos;s still not right</h2><p className="mt-1 text-sm">“{co.homeownerIssue.text}” — they&apos;ve been alerted and will call you. This page updates when they&apos;ve been back.</p></>
            ) : (
              <>
                <h2 className="text-lg font-bold">✅ Your roof has been made safe</h2>
                <p className="mt-1 text-sm text-mute">{roofer?.short} · {when(co.madeSafeAt)}</p>
                {co.note && <p className="mt-2"><b>What they did:</b> {co.note}</p>}
                <p className={`mt-2 text-sm font-semibold ${co.followUp ? "text-warn" : "text-good"}`}>{co.followUp ? "This is a temporary fix — a permanent repair is still needed. They'll send you a quote." : "Job done — no more work needed."}</p>
                {pics.length > 0 && (
                  <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6" aria-label="Photos from the roofer">
                    {pics.map((p) => <li key={p.key}><a href={`/api/job-photo/${job.id}/${p.key}`} target="_blank" rel="noopener" className="block aspect-square overflow-hidden rounded-xl ring-1 ring-edge">
                      {/* eslint-disable-next-line @next/next/no-img-element -- private photo behind an access check */}
                      <img src={`/api/job-photo/${job.id}/${p.key}`} alt={p.caption ?? `${p.stage} photo`} loading="lazy" className="size-full object-cover" /></a></li>)}
                  </ul>
                )}
                {co.homeownerOkAt ? <p className="mt-3 text-sm font-semibold text-good">👍 You confirmed it&apos;s sorted — thank you.</p> : co.followUp && job.status !== "quoted" ? null : <MadeSafeAnswer token={req.token} />}
              </>
            )}
          </section>
        );
      })()}
      {mine && pageRoofer && est && (
        <section className="brand-scope surface rise mb-5 p-4 sm:p-5" style={{ "--brand-raw": pageRoofer.color } as React.CSSProperties}>
          <h2 className="text-lg font-bold">Your instant price from {pageRoofer.short}</h2>
          {est.noPrice ? <p className="mt-1 text-sm text-mute">{pageRoofer.short} will look at what you need and come back to you with a price.</p> : (
            <p className="mt-1"><b className="text-2xl">{gbp(est.low ?? 0)} – {gbp(est.high ?? 0)}</b> <span className="text-sm text-mute">· {est.details} · {est.basis}. Final price confirmed at the free inspection.</span></p>
          )}
          {canBook && (
            <div className="mt-3 max-w-lg">
              <h3 className="mb-2 font-semibold">Book your free inspection</h3>
              <InspectionPicker token={req.token} days={inspectionDays(now)} taken={takenSlots(db.serviceRequests, pageRoofer.id, now)} />
            </div>
          )}
          {est.service === "roof" && status !== "cancelled" && (() => {
            const look = lookFromDetails(est.details);
            const ph = req.photos?.[0];
            return <div className="mt-3 max-w-lg"><RoofBuilder brand={pageRoofer.short} {...look} roofLabel={est.details.replace(/\s*\(([^)]*)\)/, (_, c: string) => `, ${c.toLowerCase()}`)} propertyType={est.propertyType}
              photo={ph ? `/api/request-photo/${req.id}/${ph.key}` : undefined} token={req.token} saved={req.house} roofM2={est.roofM2} measured={est.measured} /></div>;
          })()}
          {est.service === "solar" && !est.noPrice && status !== "cancelled" && (() => {
            const ph = req.photos?.[0];
            return <div className="mt-3 max-w-lg"><RoofBuilder brand={pageRoofer.short} kind="slate" colour="Blue-grey" roofLabel="" solar={{ kw: Number(est.details.match(/(\d+)\s*kW/)?.[1]) || 4 }} propertyType={est.propertyType}
              photo={ph ? `/api/request-photo/${req.id}/${ph.key}` : undefined} token={req.token} saved={req.house} /></div>;
          })()}
          {est.waitlist && status === "open" && <p className="mt-2 text-sm text-mute">{pageRoofer.short} is fully booked at the moment and will be in touch as soon as they have space. Questions? Call {pageRoofer.phone}.</p>}
        </section>
      )}
      {mine && cmp && (cmp.cards.length > 0 || (status !== "cancelled" && status !== "expired")) && (
        <section className="surface rise mb-5 p-4 sm:p-5">
          <h2 className="text-lg font-bold">{chosenBy ? "Your quotes" : "Compare your quotes"}</h2>
          <div className="mt-2"><QuoteCompare token={req.token} cards={cmp.cards} waiting={cmp.waiting} chosen={!!chosenBy} /></div>
        </section>
      )}
      {hasRoofer(live) && (
        <section className="surface rise mb-5 p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-lg font-bold"><span className="live-dot" aria-hidden />Live map</h2>
          <p className="mb-3 mt-0.5 text-sm text-mute">{req.kind === "emergency" ? "Your roofer's crew on the way to you — " : ""}crew visits and material deliveries for this job.</p>
          <HomeTracker live={live} serverNow={now} />
        </section>
      )}

      {mine && (status === "open" || status === "accepted" || req.photos?.length) && (
        <section className="surface rise mb-5 p-4 sm:p-5">
          <h2 className="text-lg font-bold">Photos of the problem</h2>
          {photosFailed > 0 && <p className="mt-1 text-sm font-semibold text-bad">{photosFailed} photo{photosFailed === 1 ? "" : "s"} didn&apos;t send — add {photosFailed === 1 ? "it" : "them"} again below.</p>}
          <p className="mb-3 mt-0.5 text-sm text-mute">{req.photos?.length ? "Your roofers can see these." : "Add photos so your roofer can see what they're coming to."}</p>
          <RequestPhotos req={req} />
          {(status === "open" || status === "accepted") && <div className="mt-3"><AddMorePhotos token={req.token} room={MAX_REQUEST_PHOTOS - (req.photos?.length ?? 0)} /></div>}
        </section>
      )}
      <section className="surface rise mb-5 p-4 sm:p-5" style={{ "--i": 1 } as React.CSSProperties}>
        <h2 className="text-lg font-bold">Your roofers</h2>
        <ul className="mt-2 divide-y divide-edge/60">
          {req.offers.map((o) => {
            const r = db.orgs.find((x) => x.id === o.rooferId);
            const Icon = o.status === "accepted" ? CheckCircle2 : o.status === "sent" ? Clock : o.status === "declined" ? XCircle : Circle;
            return (
              <li key={o.rooferId} className="flex flex-wrap items-start gap-3 py-3">
                {r && <CompanyMark org={r} height={40} />}
                <div className="min-w-0 flex-1 basis-56">
                  <b className="block">{r?.name.replace(" (demo)", "")}</b>
                  {(() => { const ph = mine ? rooferPhases(db, req, o, live) : []; return ph.length ? <RooferLiveStatus phases={ph} serverNow={now} /> : (
                  <p className={`mt-0.5 inline-flex items-center gap-1.5 text-sm font-semibold ${o.status === "accepted" ? "text-good" : o.status === "declined" ? "text-bad" : "text-mute"}`}>
                    <Icon size={16} aria-hidden />
                    {o.outcome === "chosen" ? "✓ You chose them" : o.outcome === "not_chosen" ? "Not chosen" : o.status === "accepted" ? (req.kind === "emergency" ? `Coming out — expected ${when(o.visitAt!)}` : o.quote ? (mine ? `Quote sent — £${o.quote.price.toLocaleString("en-GB")}` : "Quote sent") : o.visitAt ? `Survey booked — ${when(o.visitAt)}, quote to follow` : "Preparing a quote") : o.status === "sent" ? "Hasn't replied yet" : o.status === "declined" ? `Can't take it (${o.reason})` : "Not needed — another roofer took it"}
                  </p>
                  ); })()}
                  {o.status === "accepted" && o.outcome !== "not_chosen" && mine && r && (r.phone
                    ? <p className="mt-1 text-sm">Their number: <b className="select-all tabular">{r.phone}</b> <a href={`tel:${r.phone.replace(/\s/g, "")}`} className="ml-1 inline-flex items-center gap-1 font-semibold text-brand"><Phone size={14} aria-hidden />Call</a></p>
                    : <p className="mt-1 text-sm text-mute">They&apos;ll call you on the number you gave.</p>)}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {mine && status !== "cancelled" && groupsForJob(req.jobType).length > 0 && (
        <section className="surface rise mb-5 p-4 sm:p-5" style={{ "--i": 2 } as React.CSSProperties}>
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1 basis-60">
              <h2 className="text-lg font-bold">Your materials</h2>
              {saved && <p className="text-sm font-semibold text-good">✓ Saved — your roofer can see your choices.</p>}
              {req.materialChoices?.length ? (
                <ul className="mt-1 space-y-0.5 text-sm">{req.materialChoices.map((c) => <li key={c.group}><span className="text-mute">{CHOICE_GROUPS.find((g) => g.id === c.group)?.label}:</span> <b>{db.products.find((p) => p.sku === c.sku)?.name ?? c.sku}</b></li>)}</ul>
              ) : <p className="mt-1 text-sm text-mute">Pick the slates, ridge, underlay and more from what local suppliers stock — or leave it to your roofer.</p>}
            </div>
            {req.materialsOrderedAt
              ? <p className="text-sm font-semibold text-good">✓ Ordered by your roofer — see Job history in My roof</p>
              : <Link href={`/find/r/${token}/materials`} className="inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white">{req.materialChoices?.length ? "Change materials" : "Choose your materials"}</Link>}
          </div>
        </section>
      )}

      <section className="surface rise mb-5 p-4 sm:p-5" style={{ "--i": 3 } as React.CSSProperties}>
        <h2 className="text-lg font-bold">What&apos;s happened</h2>
        <ol className="mt-2 space-y-2 text-sm">
          {[...req.timeline].reverse().map((t, i) => <li key={i} className="flex gap-3"><span className="w-36 shrink-0 tabular text-mute">{when(t.at)}</span><span>{t.text}</span></li>)}
        </ol>
      </section>
      <div className="flex flex-wrap gap-2">
        {mine && (status === "open" || (req.kind === "quote" && status === "accepted" && !req.chosenAt)) && <CancelRequest token={req.token} />}
        <Link href="/me" className="inline-flex min-h-11 items-center rounded-xl border border-edge px-4 font-semibold">My roof</Link>
        {(status === "expired" || status === "cancelled") && <Link href="/find" className="inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white">Search again</Link>}
      </div>
      <p className="mt-3 text-xs text-mute">Keep this page&apos;s link — it&apos;s private to you.</p>
    </HomeShell>
  );
}
