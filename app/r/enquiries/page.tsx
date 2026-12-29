import Link from "next/link";
import { AlertTriangle, ClipboardList, MapPin } from "lucide-react";
import { requireMe } from "@/lib/auth";
import { canManage, seesMoney } from "@/lib/biz/common";
import { clock } from "@/lib/format";
import { awaitingAnswer, earliestFreeDay, enquiriesFor, jobTypeLabel, offerOf } from "@/lib/biz/marketplace";
import { milesBetween } from "@/lib/geo";
import { bookings } from "@/lib/biz/assign";
import { Badge, Card, Empty } from "@/components/ui";
import { EnquiryActions } from "@/components/biz/EnquiryActions";
import { QuoteForm } from "@/components/biz/QuoteForm";
import { quoteLive, shortDay } from "@/lib/biz/quotes";
import { RequestPhotos } from "@/components/home/RequestPhotos";
import type { ServiceRequest } from "@/lib/types";
import { houseLine } from "@/lib/roof3d";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
// "YYYY-MM-DDTHH:MM" in UK time, for the datetime box (the browser reads it as the viewer's local time)
const local = (t: number) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(t).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour === "24" ? "00" : p.hour}:${p.minute}`; };

/** Homeowners' requests from "Find a verified roofer". Accept to book a survey (or send a crew); it lands in Jobs. */
export default async function Enquiries() {
  const { db, org, user } = await requireMe("roofer");
  const now = clock();
  const mgr = canManage(user.role);
  const all = enquiriesFor(db, org);
  const open = all.filter((r) => awaitingAnswer(r, now) && offerOf(r, org.id)?.status === "sent");
  // Quote requests I've taken on that the homeowner hasn't decided yet: send / update my quote here
  const quoting = all.filter((r) => !open.includes(r) && r.kind === "quote" && offerOf(r, org.id)?.status === "accepted" && !r.chosenAt && r.status === "accepted");
  const done = all.filter((r) => !open.includes(r) && !quoting.includes(r)).slice(0, 15);
  const gbp = (n: number) => `£${n.toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;
  const free = earliestFreeDay(db, org.id, now, false);
  // Crew to send: the squad leader (lead trade) is suggested; anyone already on a job today is flagged
  const today = local(now).slice(0, 10);
  const booked = bookings(db, org.id);
  const crew = db.workers.filter((w) => w.rooferId === org.id && w.active)
    .map((w) => ({ id: w.id, name: w.name, trade: w.trade, lead: /lead|squad/i.test(w.trade), busy: !!booked.get(w.id)?.has(today) }))
    .sort((a, b) => Number(b.lead) - Number(a.lead) || Number(a.busy) - Number(b.busy));
  // Survey: 10:00 on the first free day — or, if that's today and 10:00 has passed, the next full hour (tomorrow 10:00 after 5pm)
  const nowLocal = local(now);
  const hourNow = Number(nowLocal.slice(11, 13));
  const surveySuggest = free > nowLocal.slice(0, 10) || hourNow < 10 ? `${free}T10:00`
    : hourNow < 17 ? `${free}T${String(hourNow + 1).padStart(2, "0")}:00` : `${local(now + 86_400_000).slice(0, 10)}T10:00`;
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Enquiries</h1>
      <p className="mb-4 max-w-3xl text-sm text-mute">Homeowners who found you on <b>Find a verified roofer</b>, and customers from <Link href="/r/quote-page" className="font-semibold text-brand underline">your own quote page</Link>. You&apos;re listed because of your finished work on the D&amp;G Roof Network — no lead fees. Accept to book a survey or send a crew; the customer and a quote job are created for you.</p>
      <Card title={`Waiting for your answer (${open.length})`} className="mb-5">
        {open.length ? (
          <ul className="-mx-4 divide-y divide-edge/60">
            {open.map((r, i) => {
              const h = db.homeowners.find((x) => x.id === r.homeownerId);
              const mi = milesBetween(org.town, r.town);
              const others = r.offers.length - 1;
              return (
                <li key={r.id} className="rise flex flex-wrap gap-4 px-4 py-4" style={{ "--i": i } as React.CSSProperties}>
                  <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-xl ${r.kind === "emergency" ? "bg-bad-tint text-bad" : "bg-brand-tint text-brand"}`}>{r.kind === "emergency" ? <AlertTriangle size={20} /> : <ClipboardList size={20} />}</span>
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="flex flex-wrap items-center gap-2">{r.kind === "emergency" ? <Badge tone="red">Emergency</Badge> : <Badge tone="teal">Quote</Badge>}{r.source === "page" && <PageBadge r={r} />}<b>{jobTypeLabel(r.jobType)}</b><span className="inline-flex items-center gap-1 text-sm text-mute"><MapPin size={14} aria-hidden />{r.town}{mi != null ? ` · ${Math.round(mi)} mi` : ""}</span></p>
                    {r.source === "page" && <PagePrice r={r} />}
                    {r.description && <p className="mt-1 text-sm">“{r.description}”</p>}
                    {r.photos?.length ? <div className="mt-2 max-w-md"><p className="mb-1 text-xs font-semibold text-mute">📷 {r.photos.length} photo{r.photos.length === 1 ? "" : "s"} from the homeowner — tap to open</p><RequestPhotos req={r} small /></div> : null}
                    {r.source === "page" ? (
                      <p className="mt-1 text-xs text-mute">{h ? <><b className="text-ink">{h.name}</b> · <a href={`tel:${h.phone}`} className="font-semibold text-brand underline">{h.phone}</a>{h.email ? ` · ${h.email}` : ""} · </> : ""}{r.address} · sent {when(r.createdAt)} from your own quote page, so it came only to you. They haven&apos;t picked an inspection time yet: call them, or accept to book it.</p>
                    ) : <p className="mt-1 text-xs text-mute">{h ? `${h.name.split(" ")[0]} · ` : ""}sent {when(r.createdAt)} · {others > 0 ? `also sent to ${others} other verified roofer${others === 1 ? "" : "s"}${r.kind === "emergency" ? " — first to accept gets it" : ""}` : "sent only to you"}. Full name, phone and address are shared when you accept.</p>}
                  </div>
                  <div className={r.kind === "quote" ? "basis-full" : "basis-full sm:basis-auto"}>
                    {mgr ? <EnquiryActions id={r.id} emergency={r.kind === "emergency"} suggest={r.kind === "emergency" ? local(now + 90 * 60_000) : surveySuggest} earliest={free} crew={crew} canQuote={seesMoney(user.role)} /> : <p className="text-sm text-mute">The owner or office answers enquiries.</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <Empty>No enquiries waiting. New ones appear here and in your to-do list.</Empty>}
      </Card>
      {quoting.length > 0 && (
        <Card title={`Your quotes — waiting for the homeowner to choose (${quoting.length})`} className="mb-5">
          <ul className="-mx-4 divide-y divide-edge/60">
            {quoting.map((r) => {
              const o = offerOf(r, org.id)!;
              const q = o.quote;
              const rivals = r.offers.filter((x) => x.rooferId !== org.id && (x.status === "accepted" || x.status === "sent")).length;
              return (
                <li key={r.id} className="space-y-2 px-4 py-4">
                  <p className="flex flex-wrap items-center gap-2"><Badge tone="teal">Quote</Badge>{r.source === "page" && <PageBadge r={r} />}<b>{jobTypeLabel(r.jobType)}</b><span className="text-sm text-mute">{r.town} · sent {when(r.createdAt)}{o.visitAt ? ` · survey ${when(o.visitAt)}` : ""}</span>{o.jobId && <Link href={`/r/jobs/${o.jobId}`} className="ml-auto text-sm font-semibold text-brand">Job →</Link>}</p>
                  {r.source === "page" && <PagePrice r={r} />}
                  {r.description && <p className="text-sm">“{r.description}”</p>}
                  {r.photos?.length ? <div className="max-w-md"><RequestPhotos req={r} small /></div> : null}
                  {q ? (
                    <p className="text-sm">{seesMoney(user.role) && <><b className="tabular">{gbp(q.price)}</b>{q.vatIncluded ? " inc VAT" : ""} · </>}start from {shortDay(q.startBy)} · {q.days} day{q.days === 1 ? "" : "s"} · {q.guaranteeYears}-yr guarantee · <span className={quoteLive(q, now) ? "text-mute" : "font-semibold text-bad"}>{quoteLive(q, now) ? `valid until ${shortDay(q.validUntil)}` : `expired ${shortDay(q.validUntil)} — update it`}</span>
                      <span className="block text-mute">Sent {when(q.at)}{q.updatedAt ? ` · updated ${when(q.updatedAt)}` : ""} · {rivals ? `${rivals} other roofer${rivals === 1 ? "" : "s"} also quoting — the homeowner chooses` : "only you are quoting"}</span></p>
                  ) : <p className="text-sm font-semibold text-warn">No quote sent yet — the homeowner is waiting for it{rivals ? ` (${rivals} other roofer${rivals === 1 ? "" : "s"} also quoting)` : ""}.</p>}
                  {!seesMoney(user.role) && <p className="text-sm text-mute">{q ? "The owner sent the quote." : "The owner sends the price — they've been reminded."}</p>}
                  {seesMoney(user.role) && (
                    <details className="group" open={!q}>
                      <summary className="inline-flex min-h-10 cursor-pointer list-none items-center rounded-xl border border-brand px-3 text-sm font-semibold text-brand">{q ? "Update quote" : "Send your quote"}</summary>
                      <div className="mt-2"><QuoteForm requestId={r.id} existing={q} earliest={free} /></div>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <Card title="Answered">
        {done.length ? (
          <ul className="-mx-4 divide-y divide-edge/60 text-sm">
            {done.map((r) => {
              const o = offerOf(r, org.id)!;
              const job = o.jobId ? db.jobs.find((j) => j.id === o.jobId) : undefined;
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                  <b>{jobTypeLabel(r.jobType)}</b><span className="text-mute">· {r.town} · {when(r.createdAt)}</span>
                  <span className="ml-auto">{o.outcome === "chosen" ? <Badge tone="green">🎉 Chosen — you won it{o.quote && seesMoney(user.role) ? ` · ${gbp(o.quote.price)}` : ""}</Badge> : o.outcome === "not_chosen" ? <Badge tone="gray">Not chosen — homeowner picked another quote</Badge> : r.status === "cancelled" && o.status === "accepted" ? <Badge tone="gray">Cancelled by homeowner</Badge> : o.status === "accepted" ? <Badge tone="green">Accepted{o.visitAt ? ` · ${when(o.visitAt)}` : ""}</Badge> : o.status === "declined" ? <Badge tone="gray">Declined</Badge> : r.status === "cancelled" ? <Badge tone="gray">Cancelled by homeowner</Badge> : o.status === "sent" ? <Badge tone="gray">Lapsed — not answered in time</Badge> : <Badge tone="gray">Taken by another roofer</Badge>}</span>
                  {job && <Link href={`/r/jobs/${job.id}`} className="font-semibold text-brand">{job.ref} →</Link>}
                  {o.status === "accepted" && o.outcome !== "not_chosen" && r.photos?.length ? <div className="basis-full max-w-md"><RequestPhotos req={r} small /></div> : null}
                </li>
              );
            })}
          </ul>
        ) : <Empty>Nothing answered yet.</Empty>}
      </Card>
    </>
  );
}

/** A lead from the roofer's own quote page (not the shared Find a verified roofer). */
function PageBadge({ r }: { r: ServiceRequest }) {
  return <><Badge tone="violet">From your quote page</Badge>{r.estimate?.urgency === "urgent" && <Badge tone="red">Urgent · leaking</Badge>}{r.estimate?.waitlist && <Badge tone="amber">Waiting list</Badge>}</>;
}
/** The instant price the customer was shown, so the roofer knows what they're expecting. */
function PagePrice({ r }: { r: ServiceRequest }) {
  const e = r.estimate;
  if (!e) return null;
  const gbp = (n: number) => `£${n.toLocaleString("en-GB")}`;
  return (
    <p className="mt-1 text-sm"><span className="font-semibold">{e.noPrice ? "No instant price shown (needs a look)" : `Shown ${gbp(e.low ?? 0)} – ${gbp(e.high ?? 0)}`}</span>
      <span className="text-mute"> · {e.basis}{e.roofM2 ? ` · roof ${e.measured ? "measured from the air" : e.sizedBy === "customer" ? "measured by the customer" : "size estimated"}` : ""} · told earliest start around {new Date(`${e.earliestStart}T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" })}</span>
      {r.house && <span className="mt-0.5 block text-xs text-mute"><b className="font-semibold text-ink">Their home, as they built it in 3D:</b> {houseLine(r.house)}</span>}</p>
  );
}
