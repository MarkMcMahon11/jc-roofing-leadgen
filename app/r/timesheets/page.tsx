import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { workerName, seesMoney } from "@/lib/biz/common";
import { addDays, missingClockOut, mondayOf, shiftCost, shiftHours, ukHm } from "@/lib/biz/clock";
import { clock, dateOnly, gbp, ymd } from "@/lib/format";
import { Badge, Card, Empty, Stat, Table, btnGhost } from "@/components/ui";
import { FixShift } from "@/components/biz/time/FixShift";
import { ActButton } from "@/components/ActButton";
import { approveAsk } from "@/lib/biz/clock-actions";
import { hoursWatch, myHours, WEEK_LIMIT } from "@/lib/biz/hours";
import { btnPrimary } from "@/components/ui";

const h1 = (h: number) => (h ? h.toFixed(1) : "–");

export default async function Timesheets({ searchParams }: { searchParams: Promise<{ w?: string | string[] }> }) {
  const { db, org, user } = await requireMe("roofer", ["owner", "office"]);
  const cash = seesMoney(user.role);
  const now = clock();
  const today = ymd(now);
  const wq = (await searchParams).w;
  const w = typeof wq === "string" && /^\d{4}-\d{2}-\d{2}$/.test(wq) && Number.isFinite(Date.parse(wq)) ? mondayOf(wq) : mondayOf(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(w, i));
  const end = days[6];
  const mine = db.timesheets.filter((t) => t.rooferId === org.id);
  const week = mine.filter((t) => t.date >= w && t.date <= end).sort((a, b) => a.date.localeCompare(b.date) || a.clockIn.localeCompare(b.clockIn));
  const broken = mine.filter((t) => missingClockOut(t, now)).sort((a, b) => b.date.localeCompare(a.date));
  const workerIds = [...new Set(week.map((t) => t.workerId))].sort((a, b) => workerName(db, a).localeCompare(workerName(db, b)));
  const rows = workerIds.map((id) => {
    const ts = week.filter((t) => t.workerId === id);
    const perDay = days.map((d) => ts.filter((t) => t.date === d).reduce((s, t) => s + shiftHours(t, now), 0));
    return { id, ts, perDay, hours: perDay.reduce((s, x) => s + x, 0), cost: ts.reduce((s, t) => s + shiftCost(db, t, now), 0), missing: ts.some((t) => missingClockOut(t, now)) };
  });
  const totalHours = rows.reduce((s, r) => s + r.hours, 0);
  const totalCost = rows.reduce((s, r) => s + r.cost, 0);
  const jobRef = (id: string) => db.jobs.find((j) => j.id === id)?.ref ?? "Job";
  const watch = hoursWatch(db, org.id, now).filter((f) => !f.key.startsWith("forgot|") && !f.key.startsWith("ask|")); // those two are in "Fix missing clock-outs"
  const onNow = mine.filter((t) => !t.clockOut && t.date === today);
  const TONE = { warning: "red", action: "amber", info: "gray" } as const;
  // Every active employee's hours (and, for the owner, their pay) at a glance: this week, this month, tax year
  const people = db.workers.filter((x) => x.rooferId === org.id && x.active).map((x) => myHours(db, org.id, x.id, now)!).filter(Boolean).sort((a, b) => b.week.hours - a.week.hours || a.worker.name.localeCompare(b.worker.name));
  const sum = (k: "week" | "month" | "taxYear", f: "hours" | "pay") => people.reduce((t, p) => t + p[k][f], 0);
  const hm = (h: number) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`; };
  const dayHead = (d: string) => dateOnly(d).split(" ").slice(0, 2).join(" ");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{cash ? "Hours & pay" : "Timesheets"}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/r/timesheets?w=${addDays(w, -7)}`} className={btnGhost} aria-label="Previous week">←</Link>
          <span className="text-sm font-medium">Week of {dateOnly(w)}</span>
          {w < mondayOf(today) && <Link href={`/r/timesheets?w=${addDays(w, 7)}`} className={btnGhost} aria-label="Next week">→</Link>}
          {user.role !== "owner" && <Link href="/r/clock" className={btnGhost}>Clock in</Link>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Hours this week" value={totalHours.toFixed(1)} sub={`${(totalHours / 8).toFixed(1)} days`} />
        {cash ? <Stat label="Labour cost" value={gbp(totalCost)} sub="hours ÷ 8 × day rate" /> : <Stat label="Crew this week" value={rows.length} sub="with hours logged" />}
        <Stat label="Missing clock-outs" value={broken.length} tone={broken.length ? "bad" : "good"} sub={broken.length ? "fix below" : "all good"} />
      </div>

      <Card title={cash ? "Every employee: hours and pay" : "Every employee: hours"} action={<span className="text-sm text-mute">{people.filter((p) => p.open).length} on the clock now</span>}>
        <div className="-mx-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-mute">
              <tr><th className="px-4 py-2 font-semibold">Employee</th><th className="px-4 py-2 text-right font-semibold">This week</th><th className="px-4 py-2 text-right font-semibold">This month</th><th className="px-4 py-2 text-right font-semibold">Tax year (from 6 Apr)</th></tr>
            </thead>
            <tbody className="divide-y divide-edge">
              {people.map((p) => (
                <tr key={p.worker.id}>
                  <td className="px-4 py-2.5"><Link href={`/r/hours?w=${p.worker.id}`} className="font-semibold text-brand hover:underline">{p.worker.name}</Link>
                    <span className="block text-xs text-mute">{p.worker.trade} · {p.worker.kind === "subcontractor" ? "subcontractor" : "employee"}{p.open ? <> · <span className="font-semibold text-good">on the clock since {ukHm(p.open.clockIn)}</span></> : ""}{p.forgotten.length ? <> · <span className="font-semibold text-bad">{p.forgotten.length} to fix</span></> : ""}</span></td>
                  {(["week", "month", "taxYear"] as const).map((k) => (
                    <td key={k} className="px-4 py-2.5 text-right tabular"><b>{cash ? gbp(p[k].pay) : hm(p[k].hours)}</b><span className="block text-xs text-mute">{cash ? `${hm(p[k].hours)} · ` : ""}{p[k].days} day{p[k].days === 1 ? "" : "s"}</span></td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-edge font-semibold">
              <tr><td className="px-4 py-2.5">Total ({people.length})</td>{(["week", "month", "taxYear"] as const).map((k) => <td key={k} className="px-4 py-2.5 text-right tabular">{cash ? gbp(sum(k, "pay")) : hm(sum(k, "hours"))}<span className="block text-xs font-normal text-mute">{cash ? hm(sum(k, "hours")) : ""}</span></td>)}</tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-2 text-xs text-mute">{cash ? "Pay is hours ÷ 8 × each person's day rate at the time, before tax, NI or CIS. " : ""}Tap a name to see every shift, exactly as they see it.</p>
      </Card>

      <Card title="⏱️ Hours assistant" action={<span className="text-sm text-mute">{onNow.length} on the clock now</span>}>
        <p className="mb-2 text-sm text-mute">Checks every clock-in for you: forgotten clock-outs, late finishes, long shifts, over {WEEK_LIMIT} hours a week, no day off, too little rest, and crew on the wrong job or not clocked in. Tap a name to see their hours{cash ? " and pay" : ""} — the same page they see.</p>
        {onNow.length > 0 && <p className="mb-2 text-sm"><b>On the clock:</b> {onNow.map((t, i) => <span key={t.id}>{i ? ", " : ""}<Link href={`/r/hours?w=${t.workerId}`} className="font-medium text-brand underline-offset-2 hover:underline">{workerName(db, t.workerId)}</Link> <span className="text-mute">({jobRef(t.jobId)}, since {ukHm(t.clockIn)}{t.self ? "" : ", by the office"})</span></span>)}</p>}
        {watch.length ? (
          <ul className="-mx-4 divide-y divide-edge">
            {watch.map((f) => <li key={f.key}><Link href={`/r/hours?w=${f.workerId}`} className="flex min-h-11 items-center gap-2 px-4 py-2 text-sm hover:bg-brand-tint/40"><Badge tone={TONE[f.level]}>{f.level === "warning" ? "Check" : f.level === "action" ? "To do" : "FYI"}</Badge><span className="min-w-0 flex-1">{f.text}</span></Link></li>)}
          </ul>
        ) : <p className="text-sm text-good">All hours look right — nothing to check.</p>}
      </Card>

      {broken.length > 0 && (
        <Card title={`Fix missing clock-outs (${broken.length})`}>
          <p className="mb-3 text-sm text-mute">These shifts were never clocked out, so they count as 0 hours until fixed. Workers can send their own finish time from their phone — approve it with one tap.</p>
          <ul className="divide-y divide-edge">
            {broken.slice(0, 30).map((t) => (
              <li key={t.id} className="space-y-1.5 py-3">
                <p className="text-sm"><b>{workerName(db, t.workerId)}</b> · {dateOnly(t.date)} · {jobRef(t.jobId)}{t.ask && <> · <Badge tone="amber">says they finished at {ukHm(t.ask.out)}</Badge></>}{t.ask?.note && <span className="text-mute"> “{t.ask.note}”</span>}</p>
                {t.ask && <ActButton action={approveAsk.bind(null, t.id)} className={btnPrimary}>Approve {ukHm(t.ask.out)}</ActButton>}
                <FixShift id={t.id} inHm={ukHm(t.clockIn)} outHm={t.ask ? ukHm(t.ask.out) : ""} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Hours per worker">
        {rows.length ? (
          <Table head={["Worker", ...days.map(dayHead), "Hours", ...(cash ? ["Cost"] : [])]}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-2 font-medium"><Link href={`/r/hours?w=${r.id}`} className="text-brand hover:underline">{workerName(db, r.id)}</Link> {r.missing && <Badge tone="red">fix</Badge>}</td>
                {r.perDay.map((x, i) => <td key={i} className="px-4 py-2 text-right tabular">{h1(x)}</td>)}
                <td className="px-4 py-2 text-right font-semibold tabular">{r.hours.toFixed(1)}</td>
                {cash && <td className="px-4 py-2 text-right tabular">{gbp(r.cost)}</td>}
              </tr>
            ))}
          </Table>
        ) : <Empty>No shifts this week.</Empty>}
      </Card>

      {rows.length > 0 && (
        <Card title="Shifts this week">
          <div className="space-y-2">
            {rows.map((r) => (
              <details key={r.id} className="rounded-lg border border-edge">
                <summary className="flex min-h-10 cursor-pointer items-center justify-between gap-2 px-3 text-sm font-medium"><span>{workerName(db, r.id)}</span><span className="text-mute">{r.ts.length} shift{r.ts.length === 1 ? "" : "s"}</span></summary>
                <ul className="divide-y divide-edge border-t border-edge px-3">
                  {r.ts.map((t) => (
                    <li key={t.id} className="space-y-1.5 py-2.5">
                      <p className="text-sm">{dateOnly(t.date)} · {jobRef(t.jobId)} · {ukHm(t.clockIn)}–{t.clockOut ? ukHm(t.clockOut) : "?"} · {shiftHours(t, now).toFixed(1)} h{t.where ? " · 📍" : ""}</p>
                      {(t.clockOut || t.date < today) && <FixShift id={t.id} inHm={ukHm(t.clockIn)} outHm={t.clockOut ? ukHm(t.clockOut) : ""} />}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
