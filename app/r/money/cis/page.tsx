import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { CIS_LABEL, cisMonth, lastCisMonth } from "@/lib/biz/money";
import { clock, dateOnly, gbp, num } from "@/lib/format";
import { Card, Empty, Stat, Table, btnGhost } from "@/components/ui";

const monthName = (m: string) => new Date(`${m}-05T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const shift = (m: string, by: number) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo - 1 + by, 1)).toISOString().slice(0, 7); };

export default async function Cis({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const { db, org } = await requireMe("roofer", ["owner", "office"]);
  const latest = lastCisMonth(clock());
  const month = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : latest;
  const { rows, totals, period } = cisMonth(db, org.id, month);
  const months = Array.from({ length: 12 }, (_, k) => shift(latest, 1 - k));
  return (
    <div className="space-y-5">
      <div>
        <Link href="/r/money" className="inline-flex min-h-10 items-center text-sm text-brand">← Money</Link>
        <h1 className="text-2xl font-bold">CIS deductions</h1>
        <p className="max-w-3xl text-sm text-mute">Construction Industry Scheme figures for your monthly CIS300 return, worked out from subcontractors&apos; timesheets (hours ÷ 8 × day rate). Deductions apply to labour only: materials the subcontractor supplies are excluded, and VAT is never deducted.</p>
      </div>
      <form className="flex flex-wrap items-end gap-2" action="/r/money/cis">
        <div className="min-w-0 flex-1 sm:flex-none">
          <label htmlFor="cm" className="mb-1 block text-sm font-medium">Tax month ending</label>
          <select id="cm" name="m" defaultValue={month} className="min-h-10 w-full rounded-lg border border-slate-400 bg-white px-3 text-base sm:w-64">
            {months.map((x) => <option key={x} value={x}>5 {monthName(x)}{x === latest ? " (latest)" : ""}</option>)}
            {!months.includes(month) && <option value={month}>5 {monthName(month)}</option>}
          </select>
        </div>
        <button className={btnGhost}>Show</button>
        <a href={`/api/export/cis?m=${month}`} className={btnGhost}>Download CSV</a>
      </form>
      <p className="text-sm">Period <b>{dateOnly(period.from)} – {dateOnly(period.to)}</b> · return and payment to HMRC due by <b>{dateOnly(period.due)}</b></p>
      <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-3">
        <Stat label="Gross labour paid" value={gbp(totals.gross)} />
        <Stat label="CIS deducted" value={gbp(totals.deduction)} sub="Pay this to HMRC" tone={totals.deduction ? "warn" : undefined} />
        <Stat label="Net paid to subs" value={gbp(totals.net)} />
      </div>
      <Card title={`Subcontractors (${rows.length})`}>
        {rows.length === 0 ? <Empty>No subcontractor timesheets in this tax month.</Empty> : (
          <Table head={["Subcontractor", "UTR", "Status", "Hours", "Gross", "Materials", "Deduction", "Net paid"]}>
            {rows.map((r) => (
              <tr key={r.worker.id}>
                <td className="px-4 py-2 font-medium">{r.worker.name}</td>
                <td className="px-4 py-2 tabular">{r.worker.cis?.utr ?? <span className="text-bad">Missing</span>}</td>
                <td className="px-4 py-2">{r.worker.cis ? CIS_LABEL[r.worker.cis.status] : "Unverified (30%)"}</td>
                <td className="px-4 py-2 tabular">{num(r.hours)}</td>
                <td className="px-4 py-2 tabular">{gbp(r.gross)}</td>
                <td className="px-4 py-2 tabular text-mute">{gbp(0)}</td>
                <td className="px-4 py-2 tabular">{gbp(r.deduction)}</td>
                <td className="px-4 py-2 font-semibold tabular">{gbp(r.net)}</td>
              </tr>
            ))}
            <tr className="font-semibold"><td className="px-4 py-2" colSpan={4}>Total for the CIS300 return</td><td className="px-4 py-2 tabular">{gbp(totals.gross)}</td><td className="px-4 py-2 tabular">{gbp(0)}</td><td className="px-4 py-2 tabular">{gbp(totals.deduction)}</td><td className="px-4 py-2 tabular">{gbp(totals.net)}</td></tr>
          </Table>
        )}
        <p className="mt-3 text-xs text-mute">Each subcontractor needs a monthly payment and deduction statement within 14 days of the end of the tax month. Rates: gross 0%, registered 20%, not verified 30%.</p>
      </Card>
    </div>
  );
}
