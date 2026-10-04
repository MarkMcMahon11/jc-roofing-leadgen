import { requireMe } from "@/lib/auth";
import { productOf } from "@/lib/views";
import { Card, Empty } from "@/components/ui";
import { ReceiveForm } from "@/components/ReceiveForm";

export default async function Receive() {
  const { db, org } = await requireMe("supplier", ["manager", "counter", "yard"]);
  const sent = db.purchaseOrders.filter((p) => p.supplierId === org.id && p.status === "sent");
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Goods in</h1>
      <p className="mb-4 text-sm text-mute">When a manufacturer&apos;s lorry arrives, count what came off and enter it. Stock updates straight away; short deliveries are flagged to the manager.</p>
      <div className="space-y-5">
        {sent.length ? sent.map((po) => (
          <Card key={po.id} title={`${po.id} · ${po.vendor} · due ${po.expectedAt}`}>
            <ReceiveForm id={po.id} lines={po.lines.map((l) => ({ name: productOf(db, org.id, l.sku)?.name ?? l.sku, qty: l.qty }))} />
          </Card>
        )) : <Card><Empty>No deliveries expected. Purchase orders appear here once marked sent.</Empty></Card>}
      </div>
    </>
  );
}
