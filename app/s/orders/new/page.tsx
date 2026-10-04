import { requireMe } from "@/lib/auth";
import { catalogFor } from "@/lib/views";
import { OrderBuilder } from "@/components/OrderBuilder";

export default async function PhoneOrder() {
  const { db, org } = await requireMe("supplier", ["manager", "counter"]);
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Log a phone / counter order</h1>
      <p className="mb-4 text-sm text-mute">No more paper. The roofer gets a copy straight away to check it&apos;s right.</p>
      <OrderBuilder catalog={catalogFor(db, org.id)} mode="counter" base="/s/orders" roofers={db.orgs.filter((o) => o.kind === "roofer").map((o) => ({ id: o.id, name: o.name }))} />
    </>
  );
}
