import { requireMe } from "@/lib/auth";
import { trackedDeliveries } from "@/lib/biz/tracking";
import { clock } from "@/lib/format";
import { Tracker } from "@/components/biz/track/Tracker";
import { DeliverySchedule } from "@/components/biz/track/DeliverySchedule";

export default async function RooferDeliveries() {
  const { db, org } = await requireMe("roofer");
  const deliveries = await trackedDeliveries(db, { rooferId: org.id }, clock());
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Deliveries</h1>
      <p className="mb-4 text-sm text-mute">Everything coming to your job sites from every supplier, live: where the van is, the route from the yard, ETA, and each step from accepted to delivered. The full schedule is below.</p>
      <Tracker initial={deliveries} side="roofer" />
      <DeliverySchedule db={db} scope={{ rooferId: org.id }} base="/r/orders" showRoofer={false} />
    </>
  );
}
