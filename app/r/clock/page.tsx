import Link from "next/link";
import { redirect } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { canManage, customerOf, workerName } from "@/lib/biz/common";
import { clockableJobs, shiftHours, ukHm } from "@/lib/biz/clock";
import { clockOut } from "@/lib/biz/clock-actions";
import { clock, ymd } from "@/lib/format";
import { Badge, Card, Empty, btnPrimary } from "@/components/ui";
import { ActButton } from "@/components/ActButton";
import { ClockIn } from "@/components/biz/time/ClockIn";
import { MyShift } from "@/components/biz/time/MyShift";
import { myShiftProps } from "@/lib/biz/hours";

const hrs = (h: number) => `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, "0")}m`;

export default async function ClockPage() {
  const { db, org, user } = await requireMe("roofer");
  if (user.role === "owner") redirect("/r/timesheets"); // owners don't clock in: they see everyone's hours and pay
  const now = clock();
  const today = ymd(now);
  const jobs = clockableJobs(db, org.id, now);
  const workers = db.workers.filter((w) => w.rooferId === org.id && w.active).sort((a, b) => a.name.localeCompare(b.name));
  const shifts = db.timesheets.filter((t) => t.rooferId === org.id && t.date === today).sort((a, b) => a.clockIn.localeCompare(b.clockIn));
  const open = shifts.filter((t) => !t.clockOut);
  const jobRef = (id: string) => db.jobs.find((j) => j.id === id);
  const perWorker = new Map<string, number>();
  for (const t of shifts) perWorker.set(t.workerId, (perWorker.get(t.workerId) ?? 0) + shiftHours(t, now));

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Clock in</h1>
        <div className="flex gap-3">
          {user.workerId && <Link href="/r/hours" className="inline-flex min-h-10 items-center text-sm font-medium text-brand">My hours & pay →</Link>}
          {canManage(user.role) && <Link href="/r/timesheets" className="inline-flex min-h-10 items-center text-sm font-medium text-brand">Timesheets →</Link>}
        </div>
      </div>

      {user.workerId && <MyShift {...myShiftProps(db, org.id, user.workerId, now)} />}

      <Card title={user.workerId ? "Clock in someone without the app" : "Start a shift"}>
        {jobs.length && workers.length ? (
          <ClockIn
            jobs={jobs.map((j) => ({ id: j.id, label: `${j.today ? "" : "(not started) "}${j.ref} · ${j.title} · ${customerOf(db, j)?.name ?? j.town}` }))}
            workers={workers.map((w) => ({ id: w.id, label: w.name }))}
            crewByJob={Object.fromEntries(jobs.map((j) => [j.id, j.crewIds]))}
          />
        ) : <Empty>{workers.length ? "No booked or on-site jobs to clock on to." : "No workers set up yet."}</Empty>}
      </Card>

      <Card title={`On the clock now (${open.length})`}>
        {open.length ? (
          <ul className="divide-y divide-edge">
            {open.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="font-medium">{workerName(db, t.workerId)}</p>
                  <p className="truncate text-sm text-mute">{jobRef(t.jobId)?.ref} · in at {ukHm(t.clockIn)} · {hrs(shiftHours(t, now))}{t.where ? " · 📍" : ""}</p>
                </div>
                <ActButton action={clockOut.bind(null, t.id)} className={btnPrimary} confirm={`Clock out ${workerName(db, t.workerId)}?`}>Clock out</ActButton>
              </li>
            ))}
          </ul>
        ) : <Empty>Nobody clocked in.</Empty>}
      </Card>

      <Card title="Today's hours">
        {shifts.length ? (
          <ul className="divide-y divide-edge text-sm">
            {[...perWorker].map(([w, h]) => (
              <li key={w} className="py-2">
                <div className="flex items-center justify-between gap-2"><span className="font-medium">{workerName(db, w)}</span><span className="tabular">{hrs(h)}</span></div>
                <ul className="mt-0.5 text-mute">
                  {shifts.filter((t) => t.workerId === w).map((t) => (
                    <li key={t.id} className="flex flex-wrap gap-x-2">{jobRef(t.jobId)?.ref ?? "Job"}: {ukHm(t.clockIn)}–{t.clockOut ? ukHm(t.clockOut) : <Badge tone="amber">on the clock</Badge>}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : <Empty>No shifts yet today.</Empty>}
      </Card>
    </div>
  );
}
