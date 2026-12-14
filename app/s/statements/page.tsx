import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { companyName } from "@/lib/biz/common";
import { periodLabel, prevPeriod, statementState, statementTotal, statementTotals, unbilled, DEFAULT_TERMS } from "@/lib/biz/statements";
import { clock, dateOnly, gbp } from "@/lib/format";
import { Badge, btnGhost, Card, Empty, Stat } from "@/components/ui";
import { MakeStatements, PaymentSettings } from "@/components/biz/statements/StatementActions";

const FILTERS = [["draft", "Drafts"], ["unpaid", "Unpaid"], ["overdue", "Overdue"], ["paid", "Paid"], ["all", "All"]] as const;
type F = (typeof FILTERS)[number][0];

export default async function Statements({ searchParams }: { searchParams: Promise<{ f?: string; q?: string }> }) {
  const sp = await searchParams;
  const { db, org } = await requireMe("supplier", ["manager"]);
  const now = clock();
  const t = statementTotals(db, org.id, now);
  const f: F = FILTERS.some(([k]) => k === sp.f) ? (sp.f as F) : t.drafts ? "draft" : "unpaid";
  const q = (sp.q ?? "").trim().toLowerCase().slice(0, 60);
  const names = new Map(db.orgs.map((o) => [o.id, companyName(o)]));
  const rows = db.statements.filter((s) => s.supplierId === org.id).map((s) => ({ s, st: statementState(s, now), total: statementTotal(s), who: names.get(s.rooferId) ?? "Roofing company" }))
    .filter((r) => (f === "all" ? true : f === "draft" ? r.st.kind === "draft" : f === "paid" ? r.st.kind === "paid" : f === "overdue" ? r.st.kind === "overdue" : r.st.kind !== "paid" && r.st.kind !== "draft"))
    .filter((r) => !q || [r.s.number, r.who].some((x) => x.toLowerCase().includes(q)))
    .sort((a, b) => {
      const rank = (r: typeof a) => ["claimed", "overdue", "draft", "due", "paid"].indexOf(r.st.kind);
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      if (a.st.kind === "overdue") return b.st.days - a.st.days;
      return b.s.period.localeCompare(a.s.period) || a.who.localeCompare(b.who);
    })
    .slice(0, 300);
  const months = [1, 2, 3].map((b) => prevPeriod(now, b)).map((value) => ({ value, label: periodLabel(value) }));
  const held = unbilled(db, org.id, prevPeriod(now)).held;
  const href = (k: F) => `/s/statements?f=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Statements</h1>
        <p className="max-w-3xl text-sm text-mute">One statement a month to each roofing company, for everything that left the yard. Drafts are made for you on the 1st: check them, add any credits, then send. Overdue ones are chased at 7, 14 and 30 days.</p>
      </div>
      <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 lg:grid-cols-4">
        <Stat label="Owed to you" value={gbp(t.owed)} sub={`${t.owedCount} statement${t.owedCount === 1 ? "" : "s"} sent, inc VAT${t.claimed ? ` · ${t.claimed} say paid` : ""}`} href="/s/statements?f=unpaid" />
        <Stat label="Overdue" value={gbp(t.overdue)} sub={`${t.overdueCount} statement${t.overdueCount === 1 ? "" : "s"}`} tone={t.overdueCount ? "bad" : undefined} href="/s/statements?f=overdue" />
        <Stat label="Paid this month" value={gbp(t.paidThisMonth)} tone="good" href="/s/statements?f=paid" />
        <Stat label="On account this month" value={gbp(t.onAccount)} sub="Goods out so far, for next month's statements" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          {t.drafts > 0 && (
            <p className="rounded-xl border border-amber-300 bg-warn-tint p-3 text-sm"><b>{t.drafts} draft{t.drafts === 1 ? "" : "s"} waiting</b> ({gbp(t.draftValue)} inc VAT). Open each to check it and add any credits, or send them all at once.</p>
          )}
          <Card>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <nav className="flex flex-wrap gap-1" aria-label="Filter statements">
                {FILTERS.map(([k, l]) => <Link key={k} href={href(k)} aria-current={f === k ? "page" : undefined} className={`inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-medium ${f === k ? "bg-brand text-white" : "border border-edge bg-white hover:bg-slate-50"}`}>{l}{k === "draft" && t.drafts ? ` (${t.drafts})` : ""}</Link>)}
              </nav>
              <form className="flex min-w-0 flex-1 gap-2 sm:max-w-xs sm:flex-none" action="/s/statements">
                <input type="hidden" name="f" value={f} />
                <label htmlFor="sq" className="sr-only">Search statements</label>
                <input id="sq" name="q" defaultValue={q} placeholder="Search number or company" className="min-h-10 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 text-base focus:border-brand focus:outline-none" />
              </form>
            </div>
            {rows.length === 0 ? <Empty>{f === "draft" ? "No drafts. Make statements for a month above, or wait for the 1st." : "No statements here."}</Empty> : (
              <ul className="-mx-4 divide-y divide-edge">
                {rows.map(({ s, st, total, who }) => (
                  <li key={s.id} className={st.kind === "overdue" ? (st.days >= 14 ? "bg-bad-tint" : "bg-warn-tint") : st.kind === "claimed" ? "bg-violet-50" : ""}>
                    <Link href={`/s/statements/${s.id}`} className="grid min-h-12 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm hover:bg-slate-50/60">
                      <span className="min-w-0 truncate"><b>{s.number}</b> · {who}</span>
                      <span className="text-right font-semibold tabular">{gbp(total)}</span>
                      <span className="min-w-0 truncate text-xs text-mute">{periodLabel(s.period)} · {s.orders.length} order{s.orders.length === 1 ? "" : "s"}{s.dueAt ? ` · due ${dateOnly(s.dueAt)}` : ""}{s.chases.length ? ` · chased ×${s.chases.length}` : ""}</span>
                      <span className="text-right"><Badge tone={st.tone}>{st.label}</Badge></span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="min-w-0 space-y-4">
          <Card title="Make statements">
            <p className="mb-2 text-sm text-mute">For a month that&apos;s ended. Anything not billed yet goes on, so nothing is missed or billed twice.</p>
            <MakeStatements months={months} drafts={t.drafts} />
            {held.length > 0 && <p className="mt-3 text-sm text-warn">{held.length} order{held.length === 1 ? " is" : "s are"} held back with an open problem ({held.slice(0, 3).map((o) => o.id).join(", ")}{held.length > 3 ? "…" : ""}). {held.length === 1 ? "It goes" : "They go"} on the next statement once sorted.</p>}
          </Card>
          <Card title="Into Sage">
            <p className="mb-2 text-sm text-mute">Download each month&apos;s statements and payments as one file for Sage 50, so you don&apos;t type them in twice.</p>
            <Link href="/s/statements/sage" className={btnGhost}>Sage export</Link>
          </Card>
          <Card title="Bank details and terms">
            <p className="mb-2 text-sm text-mute">Printed on every statement so roofers can pay by transfer. Roofers get {org.terms ?? DEFAULT_TERMS} days to pay unless you change it.</p>
            <PaymentSettings bank={org.bank} terms={org.terms ?? DEFAULT_TERMS} />
          </Card>
        </div>
      </div>
    </div>
  );
}
