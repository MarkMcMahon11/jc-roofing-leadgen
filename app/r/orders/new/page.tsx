import { requireMe } from "@/lib/auth";
import { catalogFor } from "@/lib/views";
import { OrderBuilder } from "@/components/OrderBuilder";

export default async function NewOrder() {
  const { db, org } = await requireMe("roofer");
  const supplier = db.orgs.find((o) => o.kind === "supplier")!;
  const last = db.orders.filter((o) => o.rooferId === org.id && o.status !== "cancelled").sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">New order</h1>
      <p className="mb-4 text-sm text-mute">Goes straight into {supplier.name}&apos;s system. You&apos;ll see when it&apos;s accepted, picked, on the van and delivered.</p>
      <OrderBuilder catalog={catalogFor(db, supplier.id)} mode="roofer" base="/r/orders" lastOrder={last?.lines.map((l) => ({ sku: l.sku, qty: l.qty }))} />
    </>
  );
}
