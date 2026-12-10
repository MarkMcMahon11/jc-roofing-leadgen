import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { costsBetween, EXPENSE_CAT } from "@/lib/biz/fleet";
import { removeExpense } from "@/lib/biz/fleet-actions";
import { clock, dateOnly, gbp, ymd } from "@/lib/format";
import { ActButton } from "@/components/ActButton";
import { Badge, Card, Empty, Stat, Table, btnGhost } from "@/components/ui";
import { ExpenseForm } from "@/components/biz/fleet/FleetForms";

export const metadata = { title: "Running costs" };

const monthStart = (day: string, back: number) => { const d = new Date(`${day.slice(0, 7)}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString().slice(0, 10); };
const monthEnd = (start: string) => { const d = new Date(`${start}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); };
const monthName = (start: string) => new Date(`${start}T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

export default async function CostsPage() {
  const { db, org } = await requireMe("roofer", ["owner"]);
  const now = clock();
  const today = ymd(now);
  const vans = db.vehicles.filter((v) => v.rooferId === org.id);
  const thisM = costsBetween(db, org.id, monthStart(today, 0), today);
  const lastStart = monthStart(today, 1);
  const lastM = costsBetween(db, org.id, lastStart, monthEnd(lastStart));
  const months = [0, 1, 2, 3, 4, 5].map((b) => { const s = monthStart(today, b); return { s, total: costsBetween(db, org.id, s, b ? monthEnd(s) : today).total }; }).reverse();
  const top = Math.max(1, ...months.map((m) => m.total));
  const recent = costsBetween(db, org.id, monthStart(today, 2), today);
  const perVan = vans.map((v) => ({ v, total: db.expenses.filter((e) => e.vehicleId === v.id && e.date >= monthStart(today, 11)).reduce((s, e) => s + e.amount, 0) })).sort((a, b) => b.total - a.total);
  const change = lastM.total ? ((thisM.total - lastM.total) / lastM.total) * 100 : 0;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Running costs</h1>
        <p className="text-mute">Fuel, insurance, repairs, fines and everything else that isn&apos;t a job&apos;s materials or labour. It comes off your <Link href="/r/profit" className="text-brand">profit</Link>.</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label={`So far in ${monthName(monthStart(today, 0)).split(" ")[0]}`} value={gbp(thisM.total)} sub={`${thisM.rows.length} item${thisM.rows.length === 1 ? "" : "s"}`} />
        <Stat label={`All of ${monthName(lastStart).split(" ")[0]}`} value={gbp(lastM.total)} sub={lastM.total && thisM.total ? `${change >= 0 ? "+" : ""}${Math.round(change)}% so far vs last month` : undefined} />
        <Stat label="Biggest cost last month" value={lastM.byCat[0] ? EXPENSE_CAT[lastM.byCat[0][0]] : "—"} sub={lastM.byCat[0] ? gbp(lastM.byCat[0][1]) : undefined} />
      </div>

      <Card title="Last 6 months">
        <div className="flex h-40 items-end gap-2" role="img" aria-label={months.map((m) => `${monthName(m.s)} ${gbp(m.total)}`).join(", ")}>
          {months.map((m) => (
            <div key={m.s} className="flex min-w-0 flex-1 flex-col items-center gap-1">
              <span className="text-xs tabular text-mute">{m.total ? gbp(m.total) : ""}</span>
              <div className="w-full rounded-t bg-brand" style={{ height: `${Math.max(2, (m.total / top) * 110)}px` }} />
              <span className="text-xs">{monthName(m.s).slice(0, 3)}</span>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="This month by kind">
          {thisM.byCat.length ? (
            <ul className="space-y-2 text-sm">
              {thisM.byCat.map(([c, n]) => (
                <li key={c}>
                  <div className="flex justify-between"><span>{EXPENSE_CAT[c]}</span><b className="tabular">{gbp(n)}</b></div>
                  <div className="mt-1 h-2 overflow-hidden rounded bg-slate-100"><div className="h-2 bg-brand" style={{ width: `${(n / thisM.total) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          ) : <Empty>Nothing recorded this month yet.</Empty>}
        </Card>
        <Card title="Per van · last 12 months">
          {perVan.length ? (
            <ul className="divide-y divide-edge text-sm">
              {perVan.map(({ v, total }) => <li key={v.id} className="flex justify-between py-2"><Link href={`/r/vans/${v.id}`} className="text-brand"><span className="font-mono">{v.reg}</span> {v.make} {v.model}</Link><b className="tabular">{gbp(total)}</b></li>)}
            </ul>
          ) : <Empty>No vans yet. <Link href="/r/vans" className="text-brand">Add one</Link>.</Empty>}
          <p className="mt-2 text-xs text-mute">Repairs, MOTs, tyres and fines linked to the van. Fuel on a shared fuel card isn&apos;t split per van.</p>
        </Card>
      </div>

      <Card title="Add a cost"><ExpenseForm vans={vans.map((v) => ({ id: v.id, reg: v.reg }))} today={today} /></Card>

      <Card title="Last 3 months">
        {recent.rows.length ? (
          <Table head={["Date", "What", "Kind", "Amount", ""]}>
            {recent.rows.map((e) => {
              const v = vans.find((x) => x.id === e.vehicleId);
              return (
                <tr key={e.id}>
                  <td className="whitespace-nowrap px-4 py-2">{dateOnly(e.date)}</td>
                  <td className="px-4 py-2">{e.description}{v ? <span className="ml-1 font-mono text-xs text-mute">{v.reg}</span> : null}{e.auto ? <span className="ml-2"><Badge>{e.auto === "service" ? "From the garage visit" : "From the fine"}</Badge></span> : null}</td>
                  <td className="px-4 py-2">{EXPENSE_CAT[e.category]}</td>
                  <td className="px-4 py-2 text-right tabular">{gbp(e.amount)}</td>
                  <td className="px-4 py-2 text-right">{!e.auto && <ActButton action={removeExpense.bind(null, e.id)} className={`${btnGhost} min-h-10 px-2 text-xs`} confirm={`Remove "${e.description}"?`}>Remove</ActButton>}</td>
                </tr>
              );
            })}
          </Table>
        ) : <Empty>No running costs recorded yet.</Empty>}
      </Card>
    </div>
  );
}
