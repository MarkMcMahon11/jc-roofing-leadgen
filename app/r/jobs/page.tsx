import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { customerOf, JOB_STATUS_LABEL, jobsOf, canManage, seesMoney } from "@/lib/biz/common";
import { clock, dateOnly, dayLabel, gbp, when, ymd } from "@/lib/format";
import { JobsMap, type JobPin, type LeadPin } from "@/components/biz/JobsMap";
import { jobTypeLabel } from "@/lib/biz/marketplace";
import { placeOf } from "@/lib/biz/weathermap";
import { fetchForecasts, riskFor, describeCode } from "@/lib/biz/weather";
import { safetyAlerts } from "@/lib/biz/safety";
import { STATUS_LABEL } from "@/lib/engine";
import { workerName } from "@/lib/biz/common";
import { Badge, Card, Empty, btnPrimary, type Tone } from "@/components/ui";
import { sitesRunningLow, withoutPrices } from "@/lib/biz/sitematerials";
import type { Job } from "@/lib/types";

const TONE: Record<Job["status"], Tone> = { quoted: "gray", booked: "blue", in_progress: "green", complete: "teal", cancelled: "gray" };
const ORDER: Job["status"][] = ["in_progress", "booked", "quoted", "complete"];

export default async function Jobs({ searchParams }: { searchParams: Promise<{ s?: string; job?: string }> }) {
  const { db, org, user } = await requireMe("roofer");
  const sp = await searchParams;
  const s = String(sp.s ?? "");
  let jobs = jobsOf(db, org.id).filter((j) => j.status !== "cancelled");
  if (user.role === "crew") jobs = jobs.filter((j) => j.status !== "quoted");
  const shown = ORDER.includes(s as Job["status"]) ? jobs.filter((j) => j.status === s) : jobs.filter((j) => j.status !== "complete");
  const sorted = [...shown].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (a.startDate ?? "9").localeCompare(b.startDate ?? "9"));
  const mgr = canManage(user.role);
  const now = clock();
  const today = ymd(now);
  // Everything shown when a pin is tapped on the job site map.
  const onMap = sorted.filter((j) => j.status !== "complete" || s === "complete").slice(0, 80);
  const forecasts = await fetchForecasts(onMap.map((j) => j.town), org.town).catch(() => new Map());
  const safety = safetyAlerts(db, org.id, now);
  const lowSites = new Map(sitesRunningLow(db, org, now).map((x) => [x.jobId, seesMoney(user.role) ? x : withoutPrices(x)]));
  const pins: JobPin[] = onMap.map((j) => {
    const day = j.status === "in_progress" ? today : j.startDate ?? "";
    const f = forecasts.get(j.town)?.days.find((d: { date: string }) => d.date === day);
    const r = f ? riskFor(f, j.type) : null;
    const orders = db.orders.filter((o) => o.jobId === j.id && o.rooferId === org.id);
    const next = orders.filter((o) => ["submitted", "accepted", "picking", "ready", "dispatched"].includes(o.status)).sort((a, b) => a.neededBy.localeCompare(b.neededBy))[0];
    const c = customerOf(db, j);
    return {
      id: j.id, ref: j.ref, title: j.title, status: j.status, statusLabel: JOB_STATUS_LABEL[j.status], ...placeOf(j.town, j.id),
      customer: c?.name ?? "", phone: c?.phone ?? "", address: j.address,
      when: j.status === "in_progress" && j.startDate ? `Started ${dateOnly(j.startDate)} · ${j.days} day${j.days === 1 ? "" : "s"}` : j.startDate ? `${dateOnly(j.startDate)} · ${j.days} day${j.days === 1 ? "" : "s"}` : "Not booked yet",
      crew: j.crewIds.map((w) => workerName(db, w)), value: seesMoney(user.role) ? gbp(j.quoteValue) : undefined,
      orders: orders.slice(-4).map((o) => ({ id: o.id, label: `${STATUS_LABEL[o.status]} · ${db.orgs.find((x) => x.id === o.supplierId)?.short ?? ""}`, tone: (o.status === "delivered" || o.status === "collected" ? "good" : o.status === "cancelled" ? "mute" : "warn") as "good" | "warn" | "mute" })),
      nextDelivery: next ? `${next.id} ${STATUS_LABEL[next.status].toLowerCase()} — needed ${dayLabel(next.neededBy)}` : undefined,
      weather: f && r ? { level: r.level, text: r.level !== "ok" ? `${dayLabel(day)}: ${r.reason}` : `${dayLabel(day)}: ${describeCode(f.code).label}, gusts ${Math.round(f.gustMph)} mph — fine to work` } : undefined,
      flags: safety.filter((a) => a.href === `/r/jobs/${j.id}`).map((a) => a.text.replace(`${j.ref}: `, "")),
      low: lowSites.get(j.id),
    };
  });
  // New enquiries waiting for an answer (owner / office): pinned by town; the address only once it's yours
  const leads: LeadPin[] = !mgr || s ? [] : db.serviceRequests
    .filter((r) => r.status === "open" && r.offers.some((o) => o.rooferId === org.id && o.status === "sent" && !o.jobId))
    .slice(-30)
    .map((r) => {
      const page = r.source === "page";
      const h = page ? db.homeowners.find((x) => x.id === r.homeownerId) : undefined;
      const est = r.estimate;
      return {
        id: r.id, ...placeOf(r.town, r.id), town: r.town, title: jobTypeLabel(r.jobType), urgent: r.kind === "emergency" || est?.urgency === "urgent",
        received: when(r.createdAt), from: page ? "your quote page" : r.kind === "emergency" ? "an emergency call-out" : "Find a verified roofer",
        description: r.description, name: h?.name, phone: h?.phone, address: page ? r.address : undefined,
        price: seesMoney(user.role) && est?.low && est.high ? `${gbp(est.low)} – ${gbp(est.high)}` : undefined,
      };
    });
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Jobs</h1>
        {canManage(user.role) && <Link href="/r/jobs/new" className={`${btnPrimary} ml-auto`}>+ New job</Link>}
      </div>
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        {[["", "Open"], ["in_progress", "On site"], ["booked", "Booked"], ["quoted", "Quoted"], ["complete", "Complete"]].map(([k, l]) => (
          <Link key={k} href={k ? `/r/jobs?s=${k}` : "/r/jobs"} className={`inline-flex min-h-10 items-center rounded-full px-3 font-medium ring-1 ${s === k ? "bg-ink text-white ring-ink" : "bg-white ring-edge"}`}>
            {l} ({k ? jobs.filter((j) => j.status === k).length : jobs.filter((j) => j.status !== "complete").length})
          </Link>
        ))}
      </div>
      {lowSites.size > 0 && (
        <p className="mb-3 rounded-xl border border-red-300 bg-bad-tint/60 px-4 py-2.5 text-sm"><b className="text-bad">⚠ {lowSites.size} site{lowSites.size === 1 ? " is" : "s are"} running low on materials.</b> Tap a pin marked <b className="rounded-full px-1.5 uppercase" style={{ background: "#facc15", color: "#b91c1c" }}>⚠ Running low</b> — the order is already filled in{mgr ? ", just approve delivery" : "; ask the office to approve it"}.</p>
      )}
      <JobsMap jobs={pins} leads={leads} canApprove={mgr} showPrices={seesMoney(user.role)} initial={typeof sp.job === "string" && pins.some((p) => p.id === sp.job) ? sp.job : null} />
      <Card>
        {sorted.length ? (
          <ul className="-mx-4 divide-y divide-edge">
            {sorted.map((j) => (
              <li key={j.id}>
                <Link href={`/r/jobs/${j.id}`} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-3 hover:bg-slate-50">
                  <div className="min-w-0 flex-1 basis-48">
                    <div className="flex flex-wrap items-center gap-2"><b>{j.ref}</b> {j.title} <Badge tone={TONE[j.status]}>{JOB_STATUS_LABEL[j.status]}</Badge></div>
                    <div className="truncate text-sm text-mute">{customerOf(db, j)?.name} · {j.address}</div>
                  </div>
                  <div className="shrink-0 text-right text-sm">
                    <div className="font-medium">{!j.startDate ? "No date yet" : j.status === "in_progress" ? `Started ${dateOnly(j.startDate)}` : j.status === "complete" ? dateOnly(j.startDate) : dayLabel(j.startDate)}{j.days ? ` · ${j.days} day${j.days === 1 ? "" : "s"}` : ""}</div>
                    {seesMoney(user.role) && <div className="tabular text-mute">{gbp(j.quoteValue)}</div>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : <Empty>No jobs here.</Empty>}
      </Card>
    </>
  );
}
