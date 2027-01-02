import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { companyName } from "@/lib/biz/common";
import { cisMonth } from "@/lib/biz/money";
import { sendCisStatements } from "@/lib/biz/cis-actions";
import { dateOnly, gbpExact as gbp } from "@/lib/format";
import { ActButton } from "@/components/ActButton";
import { PrintButton } from "@/components/biz/photos/PrintButton";
import { btnGhost } from "@/components/ui";

// A subcontractor's CIS payment and deduction statement for one tax month: what HMRC says it must show.
export default async function CisStatement({ searchParams }: { searchParams: Promise<{ m?: string; w?: string }> }) {
  const { m, w } = await searchParams;
  const { db, org } = await requireMe("roofer", ["owner"]);
  if (!m || !/^\d{4}-(0[1-9]|1[0-2])$/.test(m) || typeof w !== "string") notFound();
  const { rows, period } = cisMonth(db, org.id, m);
  const r = rows.find((x) => x.worker.id === w);
  if (!r) notFound();
  const line = (k: string, v: React.ReactNode, strong = false) => (
    <div className={`flex justify-between gap-4 border-b border-edge py-2 ${strong ? "font-bold" : ""}`}><dt>{k}</dt><dd className="tabular text-right">{v}</dd></div>
  );
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/r/money/cis?m=${m}`} className="inline-flex min-h-10 items-center text-sm text-brand">← CIS deductions</Link>
        <span className="flex-1" />
        <PrintButton>Print / save as PDF</PrintButton>
        {r.worker.phone && <ActButton className={btnGhost} action={sendCisStatements.bind(null, m, r.worker.id)}>{r.sentAt ? "Text it again" : `Text it to ${r.worker.name}`}</ActButton>}
      </div>
      <article className="rounded-xl border border-edge bg-white p-6 print:border-0 print:p-0">
        <h1 className="text-xl font-bold">CIS payment and deduction statement</h1>
        <p className="text-sm text-mute">Construction Industry Scheme · tax month ending {dateOnly(period.to)}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <section><h2 className="text-xs font-semibold uppercase text-mute">Contractor</h2><p className="font-semibold">{companyName(org)}</p><p className="text-sm">Employer reference: {org.cisRef ?? <span className="font-semibold text-bad">not added yet</span>}</p></section>
          <section><h2 className="text-xs font-semibold uppercase text-mute">Subcontractor</h2><p className="font-semibold">{r.worker.name}</p><p className="text-sm">UTR: {r.worker.cis?.utr || <span className="font-semibold text-bad">missing</span>}</p>{r.rate === 0.3 && <p className="text-sm">Verification number: {r.worker.cis?.verification ?? "not verified"}</p>}</section>
        </div>
        <dl className="mt-5">
          {line("Gross amount paid (excluding VAT)", gbp(r.total))}
          {line("Less cost of materials", gbp(r.materials))}
          {line(`Amount liable to deduction (${r.rate * 100}%)`, gbp(r.gross))}
          {line("Amount deducted", gbp(r.deduction), true)}
          {line("Amount paid to you", gbp(r.net), true)}
        </dl>
        <p className="mt-4 text-xs text-mute">Period {dateOnly(period.from)} to {dateOnly(period.to)}. Keep this statement: HMRC counts the amount deducted towards your tax and National Insurance for the year.</p>
      </article>
    </div>
  );
}
