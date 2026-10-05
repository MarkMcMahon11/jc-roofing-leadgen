import type { Db } from "./types";
import { DAY, effectiveLines, shippedAt } from "./engine";
import { ymd } from "./format";

/** Sales = goods that left the yard (delivered, collected or on the van) in the window, valued at trade price. */
export function salesSummary(db: Db, days: number, filter: { supplierId?: string; rooferId?: string } = {}, now = Date.now()) {
  // Window starts at the beginning of the first day shown on the chart, so the total and the daily bars always agree.
  const from = Date.parse(`${ymd(now - (Math.min(days, 30) - 1) * DAY)}T00:00:00Z`) - (days > 30 ? (days - 30) * DAY : 0);
  const done = db.orders.filter((o) => ["dispatched", "delivered", "collected"].includes(o.status) && Date.parse(shippedAt(o)) >= from &&
    (!filter.supplierId || o.supplierId === filter.supplierId) && (!filter.rooferId || o.rooferId === filter.rooferId));
  const byRoofer = new Map<string, number>();
  const byCat = new Map<string, number>();
  const byItem = new Map<string, { name: string; qty: number; value: number }>();
  const byDay = new Map<string, number>();
  let total = 0;
  const prod = new Map(db.products.map((p) => [`${p.supplierId}|${p.sku}`, p]));
  for (const o of done) {
    const d = ymd(Date.parse(shippedAt(o))); // once per order, not per line
    for (const e of o.lines.flatMap(effectiveLines)) {
      const p = prod.get(`${o.supplierId}|${e.sku}`);
      if (!p) continue;
      const v = p.price * e.qty;
      total += v;
      byRoofer.set(o.rooferId, (byRoofer.get(o.rooferId) ?? 0) + v);
      byCat.set(p.category, (byCat.get(p.category) ?? 0) + v);
      const it = byItem.get(p.sku) ?? { name: p.name, qty: 0, value: 0 };
      it.qty += e.qty; it.value += v; byItem.set(p.sku, it);
      byDay.set(d, (byDay.get(d) ?? 0) + v);
    }
  }
  const sort = <T,>(m: Map<string, T>, f: (v: T) => number) => [...m].sort((a, b) => f(b[1]) - f(a[1]));
  const daysList: { day: string; value: number }[] = [];
  for (let i = Math.min(days, 30) - 1; i >= 0; i--) { const d = ymd(now - i * DAY); daysList.push({ day: d, value: byDay.get(d) ?? 0 }); }
  return {
    total, orders: done.length,
    byRoofer: sort(byRoofer, (v) => v).map(([id, value]) => ({ id, name: db.orgs.find((o) => o.id === id)?.name ?? id, value })),
    byCat: sort(byCat, (v) => v).map(([name, value]) => ({ name, value })),
    topItems: sort(byItem, (v) => v.value).slice(0, 10).map(([, v]) => v),
    daily: daysList,
  };
}
