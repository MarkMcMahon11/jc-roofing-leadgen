import { gbp, num } from "@/lib/format";
import type { salesSummary } from "@/lib/sales";
import { Card, Empty, Stat } from "./ui";

export function SalesView({ s, label = "Sales" }: { s: ReturnType<typeof salesSummary>; label?: string }) {
  const max = Math.max(1, ...s.daily.map((d) => d.value));
  const bars = (rows: { name: string; value: number }[]) => {
    const m = Math.max(1, ...rows.map((r) => r.value));
    return rows.length ? (
      <ul className="space-y-2 text-sm">
        {rows.map((r) => (
          <li key={r.name}>
            <div className="flex justify-between gap-2"><span className="min-w-0 truncate">{r.name}</span><span className="tabular font-medium">{gbp(r.value)}</span></div>
            <div className="mt-1 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-brand" style={{ width: `${(r.value / m) * 100}%` }} /></div>
          </li>
        ))}
      </ul>
    ) : <Empty>No sales yet.</Empty>;
  };
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label={`${label}, 30 days`} value={gbp(s.total)} sub="trade, ex VAT" />
        <Stat label="Orders" value={num(s.orders)} />
        <Stat label="Average order" value={gbp(s.orders ? s.total / s.orders : 0)} />
      </div>
      <Card title="Per day">
        <div className="flex h-36 items-end gap-[3px]" role="img" aria-label="Sales per day, last 30 days">
          {s.daily.map((d) => (
            <div key={d.day} className="group relative flex-1">
              <div className="rounded-t bg-brand/80 group-hover:bg-brand" style={{ height: `${Math.max(2, (d.value / max) * 136)}px` }} title={`${d.day}: ${gbp(d.value)}`} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-xs text-mute"><span>{s.daily[0]?.day}</span><span>today</span></div>
      </Card>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {s.byRoofer.length > 0 && <Card title="By roofing company">{bars(s.byRoofer)}</Card>}
        <Card title="By category">{bars(s.byCat)}</Card>
        <Card title="Top items">
          <ul className="space-y-1.5 text-sm">{s.topItems.map((i) => <li key={i.name} className="flex justify-between gap-2"><span className="min-w-0 truncate">{i.name}</span><span className="shrink-0 tabular text-mute">{num(i.qty)} · {gbp(i.value)}</span></li>)}</ul>
        </Card>
      </div>
    </div>
  );
}
