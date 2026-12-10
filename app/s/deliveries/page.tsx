import { requireMe } from "@/lib/auth";
import { trackedDeliveries } from "@/lib/biz/tracking";
import { clock } from "@/lib/format";
import { Tracker } from "@/components/biz/track/Tracker";
import { LocationShare } from "@/components/biz/track/LocationShare";
import { DeliverySchedule } from "@/components/biz/track/DeliverySchedule";
import { IncomingSection } from "@/components/biz/track/IncomingSection";
import { InboundTracker } from "@/components/biz/track/InboundTracker";
import { inboundDeliveries } from "@/lib/biz/inbound";

export default async function Deliveries() {
  const { db, org, user } = await requireMe("supplier");
  const [deliveries, inbound] = await Promise.all([trackedDeliveries(db, { supplierId: org.id }, clock()), inboundDeliveries(db, org.id, clock())]);
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Deliveries</h1>
      <p className="mb-3 text-sm text-mute">Everything moving in and out of the yard on one page: vans going out to roofers&apos; sites, lorries coming in from manufacturers, and the schedule.</p>
      <nav className="sticky top-[7.5rem] z-10 -mx-4 mb-4 flex gap-2 overflow-x-auto bg-page/95 px-4 py-2 backdrop-blur" aria-label="Sections">
        {[["#out", "🚚 Out to sites"], ["#in", "📦 Coming in"], ["#schedule", "🗓 Schedule"]].map(([h, l]) => <a key={h} href={h} className="inline-flex min-h-10 shrink-0 items-center rounded-full bg-card px-3 text-sm font-semibold ring-1 ring-edge">{l}</a>)}
      </nav>
      <section id="out" className="scroll-mt-44">
        <h2 className="mb-1 text-xl font-bold">Out to roofers&apos; sites</h2>
        <p className="mb-3 text-sm text-mute">Every van out from the yard and every drop, live: road route, ETA and status. Vans show live GPS when the driver shares their location; otherwise the position is estimated from when they left.</p>
        {(user.role === "driver" || user.role === "manager") && <LocationShare />}
        <Tracker initial={deliveries} side="supplier" />
      </section>
      <section id="in" className="mt-8 scroll-mt-44">
        <IncomingSection db={db} org={org} role={user.role} myName={user.name} tracker={<InboundTracker initial={inbound} canUpdate={["manager", "counter", "yard"].includes(user.role)} yardName={org.short} />} />
      </section>
      <div id="schedule" className="scroll-mt-44">
        <DeliverySchedule db={db} scope={{ supplierId: org.id }} base="/s/orders" showRoofer />
      </div>
    </>
  );
}
