import { requireMe } from "@/lib/auth";
import { trackedDeliveries } from "@/lib/biz/tracking";
import { clock } from "@/lib/format";
import { Tracker } from "@/components/biz/track/Tracker";

export default async function RooferTracking() {
  const { db, org } = await requireMe("roofer");
  const deliveries = await trackedDeliveries(db, { rooferId: org.id }, clock());
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Deliveries to your sites</h1>
      <p className="mb-4 text-sm text-mute">Everything coming to your job sites from every supplier: where the van is, the route from the yard, ETA, and each step from accepted to delivered.</p>
      <Tracker initial={deliveries} side="roofer" />
    </>
  );
}
