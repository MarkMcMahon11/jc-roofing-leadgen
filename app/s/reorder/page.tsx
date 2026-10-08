import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { stockRows, COVER_TARGET_DAYS, SAFETY_DAYS } from "@/lib/engine";
import { elsewhere, productOf } from "@/lib/views";
import { milesLabel } from "@/lib/geo";
import { num, when } from "@/lib/format";
import { clock } from "@/lib/format";
import { Badge, Card, Empty, btnDanger } from "@/components/ui";
import { ApprovePo } from "@/components/ApprovePo";
import { ReorderTable } from "@/components/ReorderTable";
import { ActButton } from "@/components/ActButton";
import { setPoStatus } from "@/lib/actions";

export default async function Reorder() {
  const { db, org } = await requireMe("supplier", ["manager"]);
  const rows = stockRows(db, org.id, clock());
  const row = (sku: string) => rows.find((r) => r.product.sku === sku);
  const drafts = db.purchaseOrders.filter((p) => p.supplierId === org.id && p.status === "draft").sort((a, b) => a.vendor.localeCompare(b.vendor));
  const sent = db.purchaseOrders.filter((p) => p.supplierId === org.id && p.status === "sent");
  const extra = rows.filter((r) => r.suggestQty > 0);
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Reorder</h1>
      <p className="mb-4 max-w-3xl text-sm text-mute">
        When an item drops to its reorder point the system writes a purchase order to its trusted supplier straight away, so it&apos;s ready before you run out.
        Check the amounts and press <b>Approve &amp; order</b>. Amounts cover the lead time plus about {COVER_TARGET_DAYS} days of sales and a {SAFETY_DAYS}-day buffer, rounded to the supplier&apos;s pack size.
      </p>
      <div className="space-y-5">
        {drafts.length ? drafts.map((po) => (
          <Card key={po.id} title={<span className="flex flex-wrap items-center gap-2">{po.vendor} <Badge tone="amber">Ready to approve</Badge> <span className="text-xs font-normal text-mute">{po.id}{po.auto ? " · drafted automatically" : ""} · arrives ~{po.expectedAt}</span></span>}>
            <ApprovePo id={po.id} lines={po.lines.map((l) => {
              const r = row(l.sku);
              const p = productOf(db, org.id, l.sku);
              return { sku: l.sku, name: p?.name ?? l.sku, qty: l.qty, pack: p?.restockPack ?? 1, inYard: r?.onHand ?? 0, left: r?.available ?? 0, reason: r ? `${r.perDay >= 1 ? Math.round(r.perDay) : r.perDay.toFixed(1)}/day · ${p?.leadDays}-day lead time${r.available <= 0 ? (() => { const a = elsewhere(db, org, l.sku)[0]; return a ? ` · in stock at ${a.short} (${milesLabel(a.miles)}) if you need it sooner` : ""; })() : ""}` : "", cost: (p?.price ?? 0) * 0.7 };
            })} />
          </Card>
        )) : <Card><Empty>Nothing needs ordering. Purchase orders appear here automatically when stock runs low.</Empty></Card>}

        {extra.length > 0 && (
          <Card title="Also low (dismissed recently)">
            <ReorderTable rows={extra.map((r) => ({ sku: r.product.sku, name: r.product.name, vendor: r.product.vendor, unit: r.product.unit, price: r.product.price, available: r.available, status: r.status, reason: r.reason, qty: r.suggestQty, pack: r.product.restockPack }))} />
          </Card>
        )}

        <Card title={`Ordered — on the way (${sent.length})`} action={<Link href="/s/deliveries#in" className="inline-flex min-h-10 items-center text-sm font-semibold text-brand">Coming in →</Link>}>
          {sent.length ? (
            <ul className="-mx-4 divide-y divide-edge text-sm">
              {sent.map((po) => (
                <li key={po.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                  <b>{po.id}</b> {po.vendor} <Badge tone="blue">due {po.expectedAt}</Badge>
                  <span className="text-mute">{po.lines.map((l) => `${num(l.qty)} × ${l.sku}`).join(", ")} · {when(po.createdAt)}</span>
                  <span className="ml-auto"><ActButton action={setPoStatus.bind(null, po.id, "cancelled")} className={btnDanger} confirm={`Cancel ${po.id}? Only do this if the manufacturer cancelled it.`}>Cancel</ActButton></span>
                </li>
              ))}
            </ul>
          ) : <Empty>Nothing on order.</Empty>}
          <p className="mt-3 text-xs text-mute">Next step: approved orders are emailed to the manufacturer automatically (needs each supplier&apos;s order email).</p>
        </Card>
      </div>
    </>
  );
}
