import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { customerOf } from "@/lib/biz/common";
import { shiftCost } from "@/lib/biz/clock";
import { jobProfit, LOW_MARGIN, orderCost, profitAlerts } from "@/lib/biz/profit";
import { clock, dateOnly, gbp, ymd } from "@/lib/format";
import { costsBetween, EXPENSE_CAT } from "@/lib/biz/fleet";
import { Card, Empty, Stat, Table } from "@/components/ui";

const DAY = 86_400_000;
const pctTxt = (n: number) => `${Math.round(n)}%`;

export default async function ProfitPage() {
  const { db, org } = await requireMe("roofer", ["owner"]);
  const now = clock();
  const since = now - 60 * DAY;
  const rows = db.jobs
    .filter((j) => j.rooferId === org.id && j.status === "complete" && j.completedAt && Date.parse(j.completedAt) >= since)
    .map((j) => ({ job: j, p: jobProfit(db, j, now) }))
    .sort((a, b) => (b.job.completedAt ?? "").localeCompare(a.job.completedAt ?? ""));
  const quote = rows.reduce((s, r) => s + r.p.quote, 0);
  const costs = rows.reduce((s, r) => s + r.p.costs, 0);
  const profit = quote - costs;
  const priced = rows.filter((r) => r.p.quote > 0);
  const avgMargin = priced.length ? priced.reduce((s, r) => s + r.p.marginPct, 0) / priced.length : 0;
  const byMargin = [...priced].sort((a, b) => b.p.marginPct - a.p.marginPct);
  const best = byMargin[0];
  const worst = byMargin[byMargin.length - 1];
  const low = priced.filter((r) => r.p.marginPct < LOW_MARGIN).length;

  // This month: labour from timesheets vs materials ordered.
  const month = ymd(now).slice(0, 7);
  const labourMonth = db.timesheets.filter((t) => t.rooferId === org.id && t.date.startsWith(month)).reduce((s, t) => s + shiftCost(db, t, now), 0);
  const materialsMonth = db.orders.filter((o) => o.rooferId === org.id && ymd(Date.parse(o.createdAt)).startsWith(month)).reduce((s, o) => s + orderCost(db, o), 0);
  const split = labourMonth + materialsMonth;
  const labourShare = split ? (labourMonth / split) * 100 : 0;
  const alerts = profitAlerts(db, org.id, now);
  // Running costs over the same 60 days (fuel, insurance, van repairs, fines…) come off the jobs' profit
  const running = costsBetween(db, org.id, ymd(since), ymd(now));
  const left = profit - running.total;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Job profit</h1>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Profit · last 60 days" value={gbp(profit)} tone={profit < 0 ? "bad" : "good"} sub={`${rows.length} finished job${rows.length === 1 ? "" : "s"} · ${gbp(quote)} quoted`} />
        <Stat label="Average margin" value={priced.length ? pctTxt(avgMargin) : "—"} tone={avgMargin < LOW_MARGIN ? "bad" : undefined} sub={quote ? `overall ${pctTxt((profit / quote) * 100)}` : undefined} />
        <Stat label="Best job" value={best ? pctTxt(best.p.marginPct) : "—"} sub={best ? `${best.job.ref} · ${best.job.title}` : undefined} href={best ? `/r/jobs/${best.job.id}` : undefined} />
        <Stat label="Worst job" value={worst ? pctTxt(worst.p.marginPct) : "—"} tone={worst && worst.p.marginPct < LOW_MARGIN ? "bad" : undefined} sub={worst ? `${worst.job.ref} · ${worst.job.title}` : undefined} href={worst ? `/r/jobs/${worst.job.id}` : undefined} />
      </div>

      <Card title="After running costs · last 60 days" action={<Link href="/r/costs" className="text-sm text-brand">Running costs →</Link>}>
        <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
          <div><dt className="text-mute">Profit on finished jobs</dt><dd className="text-lg font-semibold tabular">{gbp(profit)}</dd></div>
          <div><dt className="text-mute">Running costs</dt><dd className="text-lg font-semibold tabular">− {gbp(running.total)}</dd>{running.byCat.length > 0 && <dd className="text-xs text-mute">{running.byCat.slice(0, 3).map(([c, n]) => `${EXPENSE_CAT[c]} ${gbp(n)}`).join(" · ")}</dd>}</div>
          <div><dt className="text-mute">What&apos;s left</dt><dd className={`text-lg font-bold tabular ${left < 0 ? "text-bad" : "text-good"}`}>{gbp(left)}</dd></div>
        </dl>
        <p className="mt-2 text-xs text-mute">Before tax, and before the wages of anyone not booked to a job. Add fuel, insurance and other costs on the Running costs page.</p>
      </Card>

      {alerts.length > 0 && (
        <Card title="Needs a look">
          <ul className="space-y-1 text-sm">
            {alerts.slice(0, 10).map((a, i) => <li key={i}><Link href={a.href} className={`inline-flex min-h-10 items-center ${a.level === "warning" ? "text-bad" : "text-brand"}`}>{a.text}</Link></li>)}
          </ul>
        </Card>
      )}

      <Card title="This month: labour vs materials">
        {split ? (
          <div className="space-y-2 text-sm">
            <div className="flex h-4 overflow-hidden rounded bg-slate-100" role="img" aria-label={`Labour ${pctTxt(labourShare)}, materials ${pctTxt(100 - labourShare)}`}>
              <div className="h-4 bg-amber-500" style={{ width: `${labourShare}%` }} />
              <div className="h-4 bg-sky-500" style={{ width: `${100 - labourShare}%` }} />
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <span><span className="mr-1.5 inline-block size-2.5 rounded-sm bg-amber-500" />Labour <b className="tabular">{gbp(labourMonth)}</b> ({pctTxt(labourShare)})</span>
              <span><span className="mr-1.5 inline-block size-2.5 rounded-sm bg-sky-500" />Materials <b className="tabular">{gbp(materialsMonth)}</b> ({pctTxt(100 - labourShare)})</span>
            </div>
            <p className="text-xs text-mute">Labour from timesheets (hours ÷ 8 × day rate); materials ordered this month at trade price.</p>
          </div>
        ) : <Empty>No labour or materials recorded this month yet.</Empty>}
      </Card>

      <Card title={`Finished jobs · last 60 days (${rows.length})`}>
        {rows.length ? (
          <Table head={["Job", "Finished", "Quote", "Materials", "Labour", "Hire", "Profit", "Margin"]}>
            {rows.map(({ job, p }) => (
              <tr key={job.id}>
                <td className="px-4 py-2"><Link href={`/r/jobs/${job.id}`} className="font-medium text-brand">{job.ref}</Link><div className="max-w-[14rem] truncate text-xs text-mute">{job.title} · {customerOf(db, job)?.name}</div></td>
                <td className="whitespace-nowrap px-4 py-2">{job.completedAt ? dateOnly(ymd(Date.parse(job.completedAt))) : ""}</td>
                <td className="px-4 py-2 text-right tabular">{gbp(p.quote)}</td>
                <td className="px-4 py-2 text-right tabular">{gbp(p.materials)}</td>
                <td className="px-4 py-2 text-right tabular">{gbp(p.labour)}</td>
                <td className="px-4 py-2 text-right tabular">{p.hire ? gbp(p.hire) : "–"}</td>
                <td className={`px-4 py-2 text-right tabular ${p.profit < 0 ? "text-bad" : ""}`}>{gbp(p.profit)}</td>
                <td className={`px-4 py-2 text-right font-semibold tabular ${p.marginPct < LOW_MARGIN ? "text-bad" : "text-good"}`}>{p.quote ? pctTxt(p.marginPct) : "—"}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td className="px-4 py-2" colSpan={2}>Total{low ? <span className="ml-2 text-xs font-normal text-bad">{low} under {LOW_MARGIN}%</span> : null}</td>
              <td className="px-4 py-2 text-right tabular">{gbp(quote)}</td>
              <td className="px-4 py-2 text-right tabular">{gbp(rows.reduce((s, r) => s + r.p.materials, 0))}</td>
              <td className="px-4 py-2 text-right tabular">{gbp(rows.reduce((s, r) => s + r.p.labour, 0))}</td>
              <td className="px-4 py-2 text-right tabular">{gbp(rows.reduce((s, r) => s + r.p.hire, 0))}</td>
              <td className={`px-4 py-2 text-right tabular ${profit < 0 ? "text-bad" : ""}`}>{gbp(profit)}</td>
              <td className="px-4 py-2 text-right tabular">{quote ? pctTxt((profit / quote) * 100) : "—"}</td>
            </tr>
          </Table>
        ) : <Empty>No jobs finished in the last 60 days.</Empty>}
      </Card>
    </div>
  );
}
