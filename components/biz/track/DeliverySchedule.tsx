import type { Db } from "@/lib/types";
import { orderRow } from "@/lib/views";
import { dayLabel, WINDOW } from "@/lib/format";
import { Card, Empty } from "@/components/ui";
import { OrderList } from "@/components/OrderList";

/** Upcoming deliveries by day and time slot (below the live tracker on the Deliveries page). */
export function DeliverySchedule({ db, scope, base, showRoofer }: { db: Db; scope: { supplierId?: string; rooferId?: string }; base: string; showRoofer: boolean }) {
  const open = db.orders.filter((o) => o.fulfilment === "delivery" && ["submitted", "accepted", "picking", "ready", "dispatched"].includes(o.status) &&
    (!scope.supplierId || o.supplierId === scope.supplierId) && (!scope.rooferId || o.rooferId === scope.rooferId));
  const days = [...new Set(open.map((o) => o.neededBy))].sort();
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-xl font-bold">Delivery schedule</h2>
      {days.length ? (
        <div className="space-y-5">
          {days.map((d) => (
            <Card key={d} title={`${dayLabel(d)} · ${open.filter((o) => o.neededBy === d).length} deliver${open.filter((o) => o.neededBy === d).length === 1 ? "y" : "ies"}`}>
              {(["am", "pm", "any"] as const).map((w) => {
                const rows = open.filter((o) => o.neededBy === d && o.window === w).map((o) => orderRow(db, o));
                return rows.length ? <div key={w} className="mb-2"><h3 className="text-xs font-semibold uppercase tracking-wide text-mute">{WINDOW[w]}</h3><OrderList rows={rows} base={base} showRoofer={showRoofer} /></div> : null;
              })}
            </Card>
          ))}
        </div>
      ) : <Card><Empty>No deliveries booked.</Empty></Card>}
    </section>
  );
}
