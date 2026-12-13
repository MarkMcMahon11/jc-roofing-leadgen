import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { companyName } from "@/lib/biz/common";
import { owedToSuppliers, periodLabel, statementStateFor, statementTotal } from "@/lib/biz/statements";
import { clock, dateOnly, gbp } from "@/lib/format";
import { Badge, Card, Empty, Stat } from "@/components/ui";

/** Roofing company owner: the monthly statements their suppliers have sent (what's owed, what's paid). */
export default async function SupplierStatements() {
  const { db, org } = await requireMe("roofer", ["owner"]);
  const now = clock();
  const t = owedToSuppliers(db, org.id, now);
  const names = new Map(db.orgs.map((o) => [o.id, companyName(o)]));
  const rows = db.statements.filter((s) => s.rooferId === org.id && s.status === "sent").map((s) => ({ s, st: statementStateFor(s, now, "roofer"), total: statementTotal(s), who: names.get(s.supplierId) ?? "Supplier" }))
    .sort((a, b) => {
      const rank = (r: typeof a) => ["overdue", "due", "claimed", "paid"].indexOf(r.st.kind);
      return rank(a) - rank(b) || b.s.period.localeCompare(a.s.period);
    });
  const paid = rows.filter((r) => r.st.kind === "paid").reduce((s, r) => s + r.total, 0);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Supplier statements</h1>
        <p className="max-w-3xl text-sm text-mute">Your suppliers bill you once a month for everything you collected or had delivered. Each line links to the order and job, so you can check it before you pay.</p>
      </div>
      <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-3">
        <Stat label="You owe suppliers" value={gbp(t.total)} sub={`${t.count} statement${t.count === 1 ? "" : "s"}, inc VAT`} />
        <Stat label="Overdue" value={String(t.overdue)} sub={t.overdue ? "Pay these first" : "Nothing late"} tone={t.overdue ? "bad" : "good"} />
        <Stat label="Paid on statements" value={gbp(paid)} tone="good" sub="Shown below" />
      </div>
      <Card>
        {rows.length === 0 ? <Empty>No statements yet. They arrive at the start of each month.</Empty> : (
          <ul className="-mx-4 divide-y divide-edge">
            {rows.map(({ s, st, total, who }) => (
              <li key={s.id} className={st.kind === "overdue" ? (st.days >= 14 ? "bg-bad-tint" : "bg-warn-tint") : ""}>
                <Link href={`/r/statements/${s.id}`} className="grid min-h-12 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm hover:bg-slate-50/60">
                  <span className="min-w-0 truncate"><b>{who}</b> · {s.number}</span>
                  <span className="text-right font-semibold tabular">{gbp(total)}</span>
                  <span className="min-w-0 truncate text-xs text-mute">{periodLabel(s.period)} · {s.orders.length} order{s.orders.length === 1 ? "" : "s"}{s.dueAt ? ` · pay by ${dateOnly(s.dueAt)}` : ""}</span>
                  <span className="text-right"><Badge tone={st.tone}>{st.label}</Badge></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
