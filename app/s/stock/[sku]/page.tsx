import Link from "next/link";
import { clock } from "@/lib/format";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { stockRows } from "@/lib/engine";
import { userName } from "@/lib/views";
import { gbp, num, when } from "@/lib/format";
import { Card, Stat, Table } from "@/components/ui";
import { StockForms } from "@/components/StockForms";

export default async function Item({ params }: { params: Promise<{ sku: string }> }) {
  const { sku } = await params;
  const { db, org, user } = await requireMe("supplier");
  const r = stockRows(db, org.id, clock()).find((x) => x.product.sku === decodeURIComponent(sku));
  if (!r) notFound();
  const p = r.product;
  const ledger = db.movements.filter((m) => m.supplierId === org.id && m.sku === p.sku).slice(-40).reverse();
  return (
    <>
      <Link href="/s/stock" className="inline-flex min-h-10 items-center text-sm text-brand">← Yard stock</Link>
      <h1 className="mt-1 text-2xl font-bold">{p.name}</h1>
      <p className="mb-4 text-sm text-mute">{p.sku} · {p.location} · {gbp(p.price)}/{p.unit} · bought from {p.vendor}</p>
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="In yard" value={num(r.onHand)} />
        <Stat label="Reserved" value={num(r.reserved)} sub="for open orders" />
        <Stat label="Available" value={num(r.available)} tone={r.status === "out" ? "bad" : r.status === "low" ? "warn" : "good"} sub={`reorder at ${num(r.reorderPoint)}`} />
        <Stat label="Selling" value={`${r.perDay >= 10 ? Math.round(r.perDay) : r.perDay.toFixed(1)}/day`} sub={r.trendPct === -100 ? "none sold in last 2 weeks" : r.trendPct !== null ? `${r.trendPct >= 0 ? "+" : ""}${r.trendPct}% vs before` : "last 60 days"} />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card title="Stock history" className="lg:col-span-2">
          <Table head={["When", "What", "Qty", "Ref", "By"]}>
            {ledger.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-2 text-mute">{when(m.at)}</td>
                <td className="px-4 py-2 capitalize">{m.kind}{m.note ? <div className="text-xs normal-case text-mute">{m.note}</div> : null}</td>
                <td className={`px-4 py-2 font-medium tabular ${m.qty < 0 ? "text-bad" : "text-good"}`}>{m.qty > 0 ? "+" : ""}{num(m.qty)}</td>
                <td className="px-4 py-2">{m.ref?.startsWith("HR-") ? <Link className="text-brand" href={`/s/orders/${m.ref}`}>{m.ref}</Link> : m.ref ?? ""}</td>
                <td className="px-4 py-2 text-mute">{userName(db, m.by)}</td>
              </tr>
            ))}
          </Table>
        </Card>
        <StockForms sku={p.sku} role={user.role} product={{ minLevel: p.minLevel, leadDays: p.leadDays, location: p.location, price: p.price, restockPack: p.restockPack }} />
      </div>
    </>
  );
}
