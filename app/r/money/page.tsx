import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { invoiceState, invoiceTotal, KIND_LABEL, moneyTotals, VAT_LABEL } from "@/lib/biz/money";
import { clock, dateOnly, gbp } from "@/lib/format";
import { Badge, Card, Empty, Stat, btnGhost } from "@/components/ui";
import { PaymentSettings } from "@/components/biz/statements/StatementActions";
import { owedToSuppliers } from "@/lib/biz/statements";

const FILTERS = [["all", "All"], ["unpaid", "Unpaid"], ["overdue", "Overdue"], ["paid", "Paid"]] as const;
type F = (typeof FILTERS)[number][0];

export default async function Money({ searchParams }: { searchParams: Promise<{ f?: string; q?: string }> }) {
  const sp = await searchParams;
  const f: F = FILTERS.some(([k]) => k === sp.f) ? (sp.f as F) : "unpaid";
  const q = (sp.q ?? "").trim().toLowerCase().slice(0, 60);
  const { db, org } = await requireMe("roofer", ["owner"]);
  const now = clock();
  const t = moneyTotals(db, org.id, now);
  const sup = owedToSuppliers(db, org.id, now);
  const cust = new Map(db.customers.filter((c) => c.rooferId === org.id).map((c) => [c.id, c]));
  const jobs = new Map(db.jobs.filter((j) => j.rooferId === org.id).map((j) => [j.id, j]));
  const rows = db.invoices.filter((i) => i.rooferId === org.id).map((i) => ({ i, s: invoiceState(i, now), total: invoiceTotal(i), c: cust.get(i.customerId), j: jobs.get(i.jobId) }))
    .filter((r) => (f === "all" ? true : f === "paid" ? r.s.kind === "paid" : f === "overdue" ? r.s.kind === "overdue" : r.s.kind !== "paid"))
    .filter((r) => !q || [r.i.number, r.c?.name, r.j?.ref, r.j?.address].some((x) => x?.toLowerCase().includes(q)))
    .sort((a, b) => {
      const rank = (r: typeof a) => (r.s.kind === "overdue" ? 0 : r.s.kind === "due" ? 1 : 2);
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      if (a.s.kind === "overdue") return b.s.days - a.s.days;
      if (a.s.kind === "paid") return (b.i.paidAt ?? "").localeCompare(a.i.paidAt ?? "");
      return a.i.dueAt.localeCompare(b.i.dueAt);
    })
    .slice(0, 300);
  const href = (k: F) => `/r/money?f=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Money</h1>
          <p className="text-sm text-mute">Invoices, payments and chasing. Overdue invoices are chased automatically at 7, 14 and 30 days.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/r/money/cis" className={btnGhost}>CIS return</Link>
          <a href="/api/export/xero" className={btnGhost}>Export for Xero</a>
          <a href="/api/export/xero?format=quickbooks" className={btnGhost}>Export for QuickBooks</a>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 lg:grid-cols-4">
        <Stat label="Outstanding" value={gbp(t.outstanding)} sub={`${t.unpaidCount} unpaid, inc VAT`} href="/r/money?f=unpaid" />
        <Stat label="Overdue" value={gbp(t.overdue)} sub={`${t.overdueCount} invoice${t.overdueCount === 1 ? "" : "s"}`} tone={t.overdueCount ? "bad" : undefined} href="/r/money?f=overdue" />
        <Stat label="Paid this month" value={gbp(t.paidThisMonth)} tone="good" href="/r/money?f=paid" />
        <Stat label="VAT due (estimate)" value={gbp(t.vatThisQuarter)} sub={`VAT charged on invoices, ${t.quarterLabel}`} />
      </div>
      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <nav className="flex flex-wrap gap-1" aria-label="Filter invoices">
            {FILTERS.map(([k, l]) => <Link key={k} href={href(k)} aria-current={f === k ? "page" : undefined} className={`inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-medium ${f === k ? "bg-brand text-white" : "border border-edge bg-white hover:bg-slate-50"}`}>{l}</Link>)}
          </nav>
          <form className="flex min-w-0 flex-1 gap-2 sm:max-w-xs sm:flex-none" action="/r/money">
            <input type="hidden" name="f" value={f} />
            <label htmlFor="mq" className="sr-only">Search invoices</label>
            <input id="mq" name="q" defaultValue={q} placeholder="Search number, customer, job" className="min-h-10 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 text-base focus:border-brand focus:outline-none" />
          </form>
        </div>
        {rows.length === 0 ? <Empty>No invoices here.</Empty> : (
          <ul className="-mx-4 divide-y divide-edge">
            {rows.map(({ i, s, total, c, j }) => (
              <li key={i.id} className={s.kind === "overdue" ? (s.days >= 14 ? "bg-bad-tint" : "bg-warn-tint") : ""}>
                <Link href={`/r/money/invoices/${i.id}`} className="grid min-h-12 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm hover:bg-slate-50/60">
                  <span className="min-w-0 truncate"><b>{i.number}</b> · {c?.name ?? "Customer"}</span>
                  <span className="text-right font-semibold tabular">{gbp(total)}</span>
                  <span className="min-w-0 truncate text-xs text-mute">{KIND_LABEL[i.kind]} · {j?.ref ?? ""} · due {dateOnly(i.dueAt)}{i.vat !== "standard" ? ` · ${VAT_LABEL[i.vat]}` : ""}{i.chases.length ? ` · chased ×${i.chases.length}` : ""}</span>
                  <span className="text-right"><Badge tone={s.tone}>{s.label}</Badge></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Your bank details">
          <p className="mb-2 text-sm text-mute">Printed on your invoices so customers can pay by transfer.{org.bank ? "" : " Until you add them, invoices ask customers to call you for them."}</p>
          <PaymentSettings bank={org.bank} />
        </Card>
        <Card title="What you owe suppliers">
          <p className="text-sm">{sup.count ? <><b>{gbp(sup.total)}</b> on {sup.count} statement{sup.count === 1 ? "" : "s"}{sup.overdue ? <>, <b className="text-bad">{sup.overdue} overdue</b></> : ""}.</> : "Nothing owed on statements."}</p>
          <Link href="/r/statements" className="mt-2 inline-flex min-h-10 items-center text-sm font-medium text-brand">Supplier statements →</Link>
        </Card>
      </div>
    </div>
  );
}
