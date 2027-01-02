import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { CheckCircle2, Circle } from "lucide-react";
import { CIS_LABEL, cisChecklist, cisMonth, lastCisMonth } from "@/lib/biz/money";
import { markCisReturn, sendCisStatements } from "@/lib/biz/cis-actions";
import { clock, dateOnly, gbpExact as gbp, num } from "@/lib/format";
import { ActButton } from "@/components/ActButton";
import { CisMaterialsInput, CisRefForm } from "@/components/biz/money/CisControls";
import { Card, Empty, Stat, Table, btnGhost } from "@/components/ui";

const monthName = (m: string) => new Date(`${m}-05T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const shift = (m: string, by: number) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo - 1 + by, 1)).toISOString().slice(0, 7); };

export default async function Cis({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const { db, org } = await requireMe("roofer", ["owner"]);
  const latest = lastCisMonth(clock());
  const month = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : latest;
  const { rows, totals, period, record } = cisMonth(db, org.id, month);
  const now = clock();
  const steps = cisChecklist(db, org, month, now);
  const ended = steps[0].done;
  const locked = !!record?.filedAt;
  const months = Array.from({ length: 12 }, (_, k) => shift(latest, 1 - k));
  return (
    <div className="space-y-5">
      <div>
        <Link href="/r/money" className="inline-flex min-h-10 items-center text-sm text-brand">← Money</Link>
        <h1 className="text-2xl font-bold">CIS deductions</h1>
        <p className="max-w-3xl text-sm text-mute">Construction Industry Scheme figures for your monthly CIS300 return, worked out from subcontractors&apos; timesheets (hours ÷ 8 × day rate), with the statements for your subcontractors and a checklist so nothing is missed.</p>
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
      <p className="text-sm">Period <b>{dateOnly(period.from)} – {dateOnly(period.to)}</b> · return due by <b>{dateOnly(period.due)}</b>, payment by the 22nd if you pay by bank transfer</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Labour" value={gbp(totals.gross)} />
        <Stat label="Materials (no CIS)" value={gbp(totals.materials)} />
        <Stat label="CIS deducted" value={gbp(totals.deduction)} sub={record?.paidAt ? "Paid to HMRC" : "Pay this to HMRC"} tone={totals.deduction && !record?.paidAt ? "warn" : undefined} />
        <Stat label="Net paid to subs" value={gbp(totals.net)} />
      </div>

      <Card title="This month's return, step by step">
        <ol className="space-y-2">
          {steps.map((x) => (
            <li key={x.key} className="flex items-start gap-2 text-sm">
              {x.done ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-good" aria-label="Done" /> : <Circle size={18} className="mt-0.5 shrink-0 text-mute" aria-label="To do" />}
              <span className={x.done ? "" : "font-semibold"}>{x.text}</span>
            </li>
          ))}
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          {rows.length > 0 && <ActButton className={btnGhost} action={sendCisStatements.bind(null, month, undefined)} confirm={`Text each of the ${rows.length} subcontractors their statement for this month?`}>Text every subcontractor their statement</ActButton>}
          {ended && !record?.filedAt && <ActButton action={markCisReturn.bind(null, month, "filed")} confirm="Have you sent this month's CIS300 return to HMRC? This stops the reminders.">I&apos;ve filed the return with HMRC</ActButton>}
          {record?.filedAt && !record.paidAt && totals.deduction > 0 && <ActButton action={markCisReturn.bind(null, month, "paid")}>I&apos;ve paid HMRC {gbp(totals.deduction)}</ActButton>}
          {record?.filedAt && <ActButton className={btnGhost} action={markCisReturn.bind(null, month, "undo")} confirm="Mark this month as not filed? The figures can be changed again and the reminders come back.">Undo filed</ActButton>}
        </div>
        <p className="mt-3 text-xs text-mute">The app works out the figures and keeps the records. It can&apos;t send the return to HMRC for you: file it on HMRC&apos;s CIS online service or in your payroll software, using the figures above or the CSV.</p>
      </Card>

      <Card title="Your reference for the statements"><CisRefForm current={org.cisRef} /></Card>

      <Card title={`Subcontractors (${rows.length})`}>
        {rows.length === 0 ? <Empty>No subcontractor timesheets in this tax month.</Empty> : (
          <Table head={["Subcontractor", "UTR", "Status", "Hours", "Labour", "Materials", "Deduction", "Net paid", "Statement"]}>
            {rows.map((r) => (
              <tr key={r.worker.id} className="align-top">
                <td className="px-4 py-2 font-medium">{r.worker.name}{r.problems.map((p) => <span key={p} className="mt-0.5 block text-xs font-semibold text-bad">{p}</span>)}</td>
                <td className="px-4 py-2 tabular">{r.worker.cis?.utr || <span className="text-bad">Missing</span>}</td>
                <td className="px-4 py-2">{r.worker.cis ? CIS_LABEL[r.worker.cis.status] : "Unverified (30%)"}{r.worker.cis?.verification && <span className="block text-xs text-mute">{r.worker.cis.verification}</span>}</td>
                <td className="px-4 py-2 tabular">{num(r.hours)}</td>
                <td className="px-4 py-2 tabular">{gbp(r.gross)}</td>
                <td className="px-4 py-2"><CisMaterialsInput month={month} workerId={r.worker.id} name={r.worker.name} amount={r.materials} locked={locked} /></td>
                <td className="px-4 py-2 tabular">{gbp(r.deduction)}</td>
                <td className="px-4 py-2 font-semibold tabular">{gbp(r.net)}</td>
                <td className="px-4 py-2 text-sm">
                  <Link className="inline-flex min-h-10 items-center font-semibold text-brand" href={`/r/money/cis/statement?m=${month}&w=${r.worker.id}`}>View / print</Link>
                  <span className="block text-xs text-mute">{r.sentAt ? `Texted ${dateOnly(r.sentAt.slice(0, 10))}` : "Not sent yet"}</span>
                </td>
              </tr>
            ))}
            <tr className="font-semibold"><td className="px-4 py-2" colSpan={4}>Total for the CIS300 return</td><td className="px-4 py-2 tabular">{gbp(totals.gross)}</td><td className="px-4 py-2 tabular">{gbp(totals.materials)}</td><td className="px-4 py-2 tabular">{gbp(totals.deduction)}</td><td className="px-4 py-2 tabular">{gbp(totals.net)}</td><td /></tr>
          </Table>
        )}
        <p className="mt-3 text-xs text-mute">Each subcontractor needs a payment and deduction statement within 14 days of the end of the tax month. Rates: gross 0%, registered 20%, not verified 30%. CIS is taken off labour only, never off materials they bought or VAT. Enter materials without VAT.</p>
      </Card>
    </div>
  );
}
