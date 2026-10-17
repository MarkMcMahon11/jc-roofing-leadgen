import Link from "next/link";
import { AlertTriangle, ClipboardList, MapPin } from "lucide-react";
import { requireMe } from "@/lib/auth";
import { canManage } from "@/lib/biz/common";
import { clock } from "@/lib/format";
import { earliestFreeDay, enquiriesFor, isLive, jobTypeLabel, offerOf } from "@/lib/biz/marketplace";
import { milesBetween } from "@/lib/geo";
import { Badge, Card, Empty } from "@/components/ui";
import { EnquiryActions } from "@/components/biz/EnquiryActions";
import { RequestPhotos } from "@/components/home/RequestPhotos";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
// "YYYY-MM-DDTHH:MM" in UK time, for the datetime box (the browser reads it as the viewer's local time)
const local = (t: number) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(t).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour === "24" ? "00" : p.hour}:${p.minute}`; };

/** Homeowners' requests from "Find a verified roofer". Accept to book a survey (or send a crew); it lands in Jobs. */
export default async function Enquiries() {
  const { db, org, user } = await requireMe("roofer");
  const now = clock();
  const mgr = canManage(user.role);
  const all = enquiriesFor(db, org);
  const open = all.filter((r) => isLive(r, now) && offerOf(r, org.id)?.status === "sent");
  const done = all.filter((r) => !open.includes(r)).slice(0, 15);
  const free = earliestFreeDay(db, org.id, now, false);
  // Survey: 10:00 on the first free day — or, if that's today and 10:00 has passed, the next full hour (tomorrow 10:00 after 5pm)
  const nowLocal = local(now);
  const hourNow = Number(nowLocal.slice(11, 13));
  const surveySuggest = free > nowLocal.slice(0, 10) || hourNow < 10 ? `${free}T10:00`
    : hourNow < 17 ? `${free}T${String(hourNow + 1).padStart(2, "0")}:00` : `${local(now + 86_400_000).slice(0, 10)}T10:00`;
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Enquiries</h1>
      <p className="mb-4 max-w-3xl text-sm text-mute">Homeowners who found you on <b>Find a verified roofer</b>. You&apos;re listed because of your finished work on RoofLink — no lead fees. Accept to book a survey or send a crew; the customer and a quote job are created for you.</p>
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
                    <p className="flex flex-wrap items-center gap-2">{r.kind === "emergency" ? <Badge tone="red">Emergency</Badge> : <Badge tone="teal">Quote</Badge>}<b>{jobTypeLabel(r.jobType)}</b><span className="inline-flex items-center gap-1 text-sm text-mute"><MapPin size={14} aria-hidden />{r.town}{mi != null ? ` · ${Math.round(mi)} mi` : ""}</span></p>
                    {r.description && <p className="mt-1 text-sm">“{r.description}”</p>}
                    {r.photos?.length ? <div className="mt-2 max-w-md"><p className="mb-1 text-xs font-semibold text-mute">📷 {r.photos.length} photo{r.photos.length === 1 ? "" : "s"} from the homeowner — tap to open</p><RequestPhotos req={r} small /></div> : null}
                    <p className="mt-1 text-xs text-mute">{h ? `${h.name.split(" ")[0]} · ` : ""}sent {when(r.createdAt)} · {others > 0 ? `also sent to ${others} other verified roofer${others === 1 ? "" : "s"}${r.kind === "emergency" ? " — first to accept gets it" : ""}` : "sent only to you"}. Full name, phone and address are shared when you accept.</p>
                  </div>
                  <div className="basis-full sm:basis-auto">
                    {mgr ? <EnquiryActions id={r.id} emergency={r.kind === "emergency"} suggest={r.kind === "emergency" ? local(now + 90 * 60_000) : surveySuggest} /> : <p className="text-sm text-mute">The owner or office answers enquiries.</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <Empty>No enquiries waiting. New ones appear here and in your to-do list.</Empty>}
      </Card>
      <Card title="Answered">
        {done.length ? (
          <ul className="-mx-4 divide-y divide-edge/60 text-sm">
            {done.map((r) => {
              const o = offerOf(r, org.id)!;
              const job = o.jobId ? db.jobs.find((j) => j.id === o.jobId) : undefined;
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                  <b>{jobTypeLabel(r.jobType)}</b><span className="text-mute">· {r.town} · {when(r.createdAt)}</span>
                  <span className="ml-auto">{o.status === "accepted" ? <Badge tone="green">Accepted · {when(o.visitAt!)}</Badge> : o.status === "declined" ? <Badge tone="gray">Declined</Badge> : r.status === "cancelled" ? <Badge tone="gray">Cancelled by homeowner</Badge> : o.status === "sent" ? <Badge tone="gray">Lapsed — not answered in time</Badge> : <Badge tone="gray">Taken by another roofer</Badge>}</span>
                  {job && <Link href={`/r/jobs/${job.id}`} className="font-semibold text-brand">{job.ref} →</Link>}
                  {o.status === "accepted" && r.photos?.length ? <div className="basis-full max-w-md"><RequestPhotos req={r} small /></div> : null}
                </li>
              );
            })}
          </ul>
        ) : <Empty>Nothing answered yet.</Empty>}
      </Card>
    </>
  );
}
