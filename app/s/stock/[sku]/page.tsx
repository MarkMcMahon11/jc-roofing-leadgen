import { seesMoney } from "@/lib/biz/common";
import Link from "next/link";
import { clock } from "@/lib/format";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { stockRows } from "@/lib/engine";
import { againLine, userName } from "@/lib/views";
import { OrderAgainButton } from "@/components/OrderAgainButton";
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
      <p className="mb-4 text-sm text-mute">{p.sku} · {p.location}{seesMoney(user.role) ? ` · ${gbp(p.price)}/${p.unit}` : ""} · bought from <Link className="text-brand underline" href={`/s/manufacturers/${encodeURIComponent(p.vendor)}`}>{p.vendor}</Link></p>
      {["manager", "counter", "yard"].includes(user.role) && (
        <div className={`mb-5 flex flex-wrap items-start gap-3 rounded-xl border p-3 ${r.status === "out" ? "border-red-300 bg-bad-tint/60" : r.status === "low" ? "border-amber-300 bg-warn-tint/70" : "border-edge bg-card"}`}>
          <p className="min-w-[14rem] flex-1 text-sm">{r.status === "out" ? <b className="text-bad">Out of stock.</b> : r.status === "low" ? <b className="text-warn">Running low.</b> : <b>Stock is fine.</b>} {num(r.available)} {p.unit}s left, reorder point {num(r.reorderPoint)}{r.onOrder ? ` · ${num(r.onOrder)} on its way` : ""}{r.drafted ? ` · ${num(r.drafted)} on a draft to approve` : ""}.</p>
          <OrderAgainButton lines={[againLine(r)]} manager={user.role === "manager"} onOrder={r.onOrder + r.drafted} label={r.status === "ok" ? "Order more" : undefined} />
        </div>
      )}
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
        <StockForms sku={p.sku} role={user.role} product={{ minLevel: p.minLevel, leadDays: p.leadDays, location: p.location, price: seesMoney(user.role) ? p.price : 0, restockPack: p.restockPack }} />
      </div>
    </>
  );
}
