import { requireMe } from "@/lib/auth";
import { trackedDeliveries } from "@/lib/biz/tracking";
import { clock } from "@/lib/format";
import { Tracker } from "@/components/biz/track/Tracker";
import { LocationShare } from "@/components/biz/track/LocationShare";

export default async function SupplierTracking() {
  const { db, org, user } = await requireMe("supplier");
  const deliveries = await trackedDeliveries(db, { supplierId: org.id }, clock());
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Live delivery tracker</h1>
      <p className="mb-4 text-sm text-mute">Every van out from the yard and every drop, with the road route, ETA and status. Vans show live GPS when the driver shares their location; otherwise the position is estimated from when they left.</p>
      {(user.role === "driver" || user.role === "manager") && <LocationShare />}
      <Tracker initial={deliveries} side="supplier" />
    </>
  );
}
