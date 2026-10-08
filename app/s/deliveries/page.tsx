import { requireMe } from "@/lib/auth";
import { trackedDeliveries } from "@/lib/biz/tracking";
import { clock } from "@/lib/format";
import { Tracker } from "@/components/biz/track/Tracker";
import { LocationShare } from "@/components/biz/track/LocationShare";
import { DeliverySchedule } from "@/components/biz/track/DeliverySchedule";

export default async function Deliveries() {
  const { db, org, user } = await requireMe("supplier");
  const deliveries = await trackedDeliveries(db, { supplierId: org.id }, clock());
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Deliveries</h1>
      <p className="mb-4 text-sm text-mute">Every van out from the yard and every drop, live: road route, ETA and status. Vans show live GPS when the driver shares their location; otherwise the position is estimated from when they left. The full schedule is below.</p>
      {(user.role === "driver" || user.role === "manager") && <LocationShare />}
      <Tracker initial={deliveries} side="supplier" />
      <DeliverySchedule db={db} scope={{ supplierId: org.id }} base="/s/orders" showRoofer />
    </>
  );
}
