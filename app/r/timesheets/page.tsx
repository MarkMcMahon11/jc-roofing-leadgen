import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { workerName, seesMoney } from "@/lib/biz/common";
import { addDays, missingClockOut, mondayOf, shiftCost, shiftHours, ukHm } from "@/lib/biz/clock";
import { clock, dateOnly, gbp, ymd } from "@/lib/format";
import { Badge, Card, Empty, Stat, Table, btnGhost } from "@/components/ui";
import { FixShift } from "@/components/biz/time/FixShift";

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
  const dayHead = (d: string) => dateOnly(d).split(" ").slice(0, 2).join(" ");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Timesheets</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/r/timesheets?w=${addDays(w, -7)}`} className={btnGhost} aria-label="Previous week">←</Link>
          <span className="text-sm font-medium">Week of {dateOnly(w)}</span>
          {w < mondayOf(today) && <Link href={`/r/timesheets?w=${addDays(w, 7)}`} className={btnGhost} aria-label="Next week">→</Link>}
          <Link href="/r/clock" className={btnGhost}>Clock in</Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Hours this week" value={totalHours.toFixed(1)} sub={`${(totalHours / 8).toFixed(1)} days`} />
        {cash ? <Stat label="Labour cost" value={gbp(totalCost)} sub="hours ÷ 8 × day rate" /> : <Stat label="Crew this week" value={rows.length} sub="with hours logged" />}
        <Stat label="Missing clock-outs" value={broken.length} tone={broken.length ? "bad" : "good"} sub={broken.length ? "fix below" : "all good"} />
      </div>

      {broken.length > 0 && (
        <Card title={`Fix missing clock-outs (${broken.length})`}>
          <p className="mb-3 text-sm text-mute">These shifts were never clocked out, so they count as 0 hours until fixed.</p>
          <ul className="divide-y divide-edge">
            {broken.slice(0, 30).map((t) => (
              <li key={t.id} className="space-y-1.5 py-3">
                <p className="text-sm"><b>{workerName(db, t.workerId)}</b> · {dateOnly(t.date)} · {jobRef(t.jobId)}</p>
                <FixShift id={t.id} inHm={ukHm(t.clockIn)} outHm="" />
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
                <td className="px-4 py-2 font-medium">{workerName(db, r.id)} {r.missing && <Badge tone="red">fix</Badge>}</td>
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
