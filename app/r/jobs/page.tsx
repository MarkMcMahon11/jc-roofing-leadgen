import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { customerOf, JOB_STATUS_LABEL, jobsOf, canManage } from "@/lib/biz/common";
import { dayLabel, gbp } from "@/lib/format";
import { Badge, Card, Empty, btnPrimary, type Tone } from "@/components/ui";
import type { Job } from "@/lib/types";

const TONE: Record<Job["status"], Tone> = { quoted: "gray", booked: "blue", in_progress: "amber", complete: "green", cancelled: "gray" };
const ORDER: Job["status"][] = ["in_progress", "booked", "quoted", "complete"];

export default async function Jobs({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const { db, org, user } = await requireMe("roofer");
  const s = String((await searchParams).s ?? "");
  let jobs = jobsOf(db, org.id).filter((j) => j.status !== "cancelled");
  if (user.role === "crew") jobs = jobs.filter((j) => j.status !== "quoted");
  const shown = ORDER.includes(s as Job["status"]) ? jobs.filter((j) => j.status === s) : jobs.filter((j) => j.status !== "complete");
  const sorted = [...shown].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (a.startDate ?? "9").localeCompare(b.startDate ?? "9"));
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
                    <div className="font-medium">{j.startDate ? dayLabel(j.startDate) : "No date yet"}{j.days ? ` · ${j.days} day${j.days === 1 ? "" : "s"}` : ""}</div>
                    {canManage(user.role) && <div className="tabular text-mute">{gbp(j.quoteValue)}</div>}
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
