import { requireMe } from "@/lib/auth";
import { orderRow } from "@/lib/views";
import { dayLabel, WINDOW } from "@/lib/format";
import { Card, Empty } from "@/components/ui";
import { OrderList } from "@/components/OrderList";

export default async function Deliveries() {
  const { db, org } = await requireMe("supplier");
  const open = db.orders.filter((o) => o.supplierId === org.id && o.fulfilment === "delivery" && ["submitted", "accepted", "picking", "ready", "dispatched"].includes(o.status));
  const days = [...new Set(open.map((o) => o.neededBy))].sort();
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Delivery schedule</h1>
      {days.length ? (
        <div className="space-y-5">
          {days.map((d) => (
            <Card key={d} title={dayLabel(d)}>
              {(["am", "pm", "any"] as const).map((w) => {
                const rows = open.filter((o) => o.neededBy === d && o.window === w).map((o) => orderRow(db, o));
                return rows.length ? <div key={w} className="mb-2"><h3 className="text-xs font-semibold uppercase tracking-wide text-mute">{WINDOW[w]}</h3><OrderList rows={rows} base="/s/orders" /></div> : null;
              })}
            </Card>
          ))}
        </div>
      ) : <Card><Empty>No deliveries booked.</Empty></Card>}
    </>
  );
}
