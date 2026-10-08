import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { JOB_STATUS_LABEL, jobsOf } from "@/lib/biz/common";
import { hireCost, hireDays, hireIdle } from "@/lib/biz/safety";
import { offHire } from "@/lib/biz/hire-actions";
import { clock, dateOnly, gbp, ymd } from "@/lib/format";
import { Badge, Card, Empty, Stat, btnDanger, btnGhost } from "@/components/ui";
import { ActButton } from "@/components/ActButton";
import { HireForm } from "@/components/biz/hire/HireForm";

export const metadata = { title: "Plant & tool hire" };

export default async function HirePage() {
  const { db, org } = await requireMe("roofer", ["owner", "office"]);
  const now = clock();
  const mine = db.hires.filter((h) => h.rooferId === org.id);
  const onHire = mine.filter((h) => !h.offHire).map((h) => ({ h, job: h.jobId ? db.jobs.find((j) => j.id === h.jobId) : undefined, idle: hireIdle(db, h, now) }))
    .sort((a, b) => (b.idle?.days ?? -1) - (a.idle?.days ?? -1) || a.h.onHire.localeCompare(b.h.onHire));
  const past = mine.filter((h) => h.offHire).sort((a, b) => (b.offHire ?? "").localeCompare(a.offHire ?? "")).slice(0, 20);
  const perDay = onHire.reduce((s, x) => s + x.h.dailyRate, 0);
  const wasted = onHire.reduce((s, x) => s + (x.idle?.wasted ?? 0), 0);
  const idleCount = onHire.filter((x) => x.idle).length;
  const jobs = jobsOf(db, org.id).filter((j) => j.status === "booked" || j.status === "in_progress").map((j) => ({ id: j.id, label: `${j.ref} · ${j.title} · ${j.town}` }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Plant & tool hire</h1>
        <p className="text-mute">Everything on hire, what it&apos;s costing, and anything left on hire after the job finished.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="On hire now" value={onHire.length} />
        <Stat label="Costing per day" value={gbp(perDay)} />
        <Stat label="Idle — wasted so far" value={gbp(wasted)} sub={`${idleCount} item${idleCount === 1 ? "" : "s"} on finished jobs`} tone={idleCount ? "bad" : "good"} />
      </div>

      <Card title={`On hire (${onHire.length})`}>
        {onHire.length ? (
          <ul className="divide-y divide-edge">
            {onHire.map(({ h, job, idle }) => (
              <li key={h.id} className="min-w-0 py-4 first:pt-0 last:pb-0">
                {idle && <p role="alert" className="mb-2 rounded-lg border border-red-200 bg-bad-tint px-3 py-2 text-sm font-medium text-bad">Idle — job finished {idle.days} day{idle.days === 1 ? "" : "s"} ago, still costing {gbp(idle.perDay)}/day ({gbp(idle.wasted)} wasted so far).</p>}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold">{h.item}</div>
                    <div className="text-sm text-mute">{h.company}</div>
                    <div className="mt-1 text-sm">
                      {job ? <><Link href={`/r/jobs/${job.id}`} className="font-medium text-brand">{job.ref}</Link> <span className="text-mute">{job.address}</span> <Badge tone={job.status === "complete" || job.status === "cancelled" ? "red" : "blue"}>{JOB_STATUS_LABEL[job.status]}</Badge></> : <span className="text-mute">Not for a job</span>}
                    </div>
                    <div className="mt-1 text-sm text-mute">On hire since {dateOnly(h.onHire)} · {hireDays(h, now)} day{hireDays(h, now) === 1 ? "" : "s"} × {gbp(h.dailyRate)}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-semibold tabular">{gbp(hireCost(h, now))}</div>
                    <div className="text-xs text-mute">so far</div>
                  </div>
                </div>
                <div className="mt-2">
                  <ActButton action={offHire.bind(null, h.id)} className={idle ? btnDanger : btnGhost} confirm={`Off-hire the ${h.item} today and email ${h.company} to collect it?`}>Off-hire today</ActButton>
                </div>
              </li>
            ))}
          </ul>
        ) : <Empty>Nothing on hire.</Empty>}
      </Card>

      <Card title="Add a hire"><HireForm jobs={jobs} today={ymd(now)} /></Card>

      {past.length > 0 && (
        <Card title="Recently off-hired">
          <ul className="divide-y divide-edge">
            {past.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0">{h.item} <span className="text-mute">· {h.company} · {dateOnly(h.onHire)} to {dateOnly(h.offHire!)}</span></span>
                <span className="font-medium tabular">{gbp(hireCost(h, now))}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
