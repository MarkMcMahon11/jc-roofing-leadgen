import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { companyName } from "@/lib/biz/common";
import { isPeriod, periodLabel, periodOf, prevPeriod, statementNet, statementTotal, statementVat } from "@/lib/biz/statements";
import { sageCodes, sageCustomers, sageMonth, sageRefs } from "@/lib/biz/sage";
import { ukDate } from "@/lib/biz/money";
import { clock, gbp } from "@/lib/format";
import { btnGhost, btnPrimary, Card } from "@/components/ui";
import { SageCodes } from "@/components/biz/statements/StatementActions";

export default async function SagePage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const sp = await searchParams;
  const { db, org } = await requireMe("supplier", ["manager"]);
  const now = clock();
  const months = [0, 1, 2, 3, 4, 5].map((b) => prevPeriod(now, b));
  const m = sp.m && isPeriod(sp.m) && sp.m <= periodOf(now) ? sp.m : prevPeriod(now);
  const month = sageMonth(db, org.id, m);
  const refs = sageRefs(db, org);
  const codes = sageCodes(org);
  const names = new Map(db.orgs.map((o) => [o.id, companyName(o)]));
  const name = (id: string) => names.get(id) ?? "Roofing company";
  const lines = [
    ...month.invoices.map((s) => ({ key: `i${s.id}`, type: statementNet(s) < 0 ? "Credit" : "Invoice", ref: refs.get(s.rooferId)?.ref ?? "", who: name(s.rooferId), date: ukDate(s.issuedAt!), number: s.number, amount: `${gbp(Math.abs(statementNet(s)))} + ${gbp(Math.abs(statementVat(s)))} VAT` })),
    ...month.payments.map((s) => ({ key: `p${s.id}`, type: "Payment", ref: refs.get(s.rooferId)?.ref ?? "", who: name(s.rooferId), date: ukDate(s.paidAt!), number: s.number, amount: gbp(statementTotal(s)) })),
  ];
  const thisMonth = m === periodOf(now);
  const rows = sageCustomers(db, org.id).map((c) => ({ id: c.id, name: companyName(c), ...refs.get(c.id)! }));
  return (
    <div className="space-y-5">
      <div>
        <Link href="/s/statements" className="inline-flex min-h-10 items-center text-sm text-brand">← Statements</Link>
        <h1 className="text-2xl font-bold">Into Sage</h1>
        <p className="max-w-3xl text-sm text-mute">Once a month, download one file and import it into Sage 50. Every statement you sent that month goes on that company&apos;s account as an invoice, and every payment you marked as received goes in as a payment, ready to allocate. Sage stays your books: nothing goes into it until you import the file.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Card title="Pick the month">
            <nav className="mb-4 flex flex-wrap gap-1" aria-label="Month">
              {months.map((p) => <Link key={p} href={`/s/statements/sage?m=${p}`} aria-current={p === m ? "page" : undefined} className={`inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-medium ${p === m ? "bg-brand text-white" : "border border-edge bg-white hover:bg-slate-50"}`}>{periodLabel(p)}</Link>)}
            </nav>
            <dl className="grid grid-cols-1 gap-3 text-sm min-[400px]:grid-cols-2">
              <div className="rounded-xl border border-edge p-3">
                <dt className="text-mute">Statements sent in {periodLabel(m)}</dt>
                <dd className="text-lg font-semibold tabular">{month.invoices.length} · {gbp(month.gross)}</dd>
                <dd className="text-xs text-mute">{gbp(month.net)} + {gbp(month.vat)} VAT</dd>
              </div>
              <div className="rounded-xl border border-edge p-3">
                <dt className="text-mute">Payments received in {periodLabel(m)}</dt>
                <dd className="text-lg font-semibold tabular">{month.payments.length} · {gbp(month.paid)}</dd>
                <dd className="text-xs text-mute">Marked as paid in the app</dd>
              </div>
            </dl>
            {thisMonth && <p className="mt-3 rounded-xl border border-amber-300 bg-warn-tint p-3 text-sm">{periodLabel(m)} isn&apos;t over yet, so this file only has what&apos;s happened so far. Import each month once, after it ends, so nothing is missed or put in twice.</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              {lines.length ? <a href={`/api/export/sage?m=${m}`} className={btnPrimary} download>Download {periodLabel(m)} for Sage</a> : <p className="text-sm text-mute">Nothing sent or paid in {periodLabel(m)}, so there&apos;s nothing to import.</p>}
            </div>
          </Card>
          {lines.length > 0 && (
            <Card title={`What's in the file (${lines.length} line${lines.length === 1 ? "" : "s"})`}>
              <ul className="-mx-4 divide-y divide-edge text-sm">
                {lines.slice(0, 200).map((l) => (
                  <li key={l.key} className="px-4 py-2">
                    <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate"><b>{l.type}</b> · {l.number}</span><span className="shrink-0 font-semibold tabular">{l.amount}</span></div>
                    <div className="truncate text-xs text-mute">{l.who} · {l.date} · account <span className="font-mono">{l.ref}</span></div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="How to import it into Sage 50">
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              <li><b>Back up Sage first</b> (File, Backup). An import can&apos;t be undone.</li>
              <li><b>First time only:</b> check each company&apos;s account reference on this page matches the one already in your Sage. A company that isn&apos;t in Sage yet: download the customer list below and import it as <i>Customer records</i>.</li>
              <li>File, Import, choose <i>Audit trail transactions</i>, and pick the file you downloaded. The first row is the column headings.</li>
              <li>Allocate each payment to its statement in Sage, as you do now. The statement number (like ST-1004) is the reference on both.</li>
            </ol>
            <p className="mt-3 text-xs text-mute">Each statement goes in as one invoice line (VAT at 20%, tax code T1), so the balance in Sage matches the app to the penny. Payments go in with tax code T9, as payments on account.</p>
          </Card>
        </div>
        <div className="min-w-0 space-y-4">
          <Card title="Your Sage codes">
            <SageCodes sales={codes.sales} bank={codes.bank} rows={rows} />
          </Card>
          <Card title="Customer list">
            <p className="mb-2 text-sm text-mute">Every roofing company that trades with you, with its account reference, name, town, phone and contact, for Sage&apos;s <i>Customer records</i> import.</p>
            <a href="/api/export/sage?what=customers" className={btnGhost} download>Download customer list</a>
          </Card>
          <Card title="Before the first import">
            <ul className="list-disc space-y-2 pl-5 text-sm">
              <li>Already raising an invoice in Sage for each delivery? Then the statements would be counted twice. Show this page to your accountant before the first import.</li>
              <li>This file is for <b>Sage 50 Accounts</b> (installed on the office computer). Using <b>Sage Accounting</b> online instead? Tell the D&amp;G Roof Network team: it takes a different file.</li>
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
