import { requireMe } from "@/lib/auth";
import { orderRow } from "@/lib/views";
import { STATUS_LABEL } from "@/lib/engine";
import { dayLabel, gbp, when } from "@/lib/format";
import { Badge, Card, StatusBadge } from "@/components/ui";

export default async function AllOrders() {
  const { db } = await requireMe("platform");
  const list = [...db.orders].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 150);
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">All orders</h1>
      <p className="mb-4 text-sm text-mute">Read-only view across every company. Statuses: {Object.values(STATUS_LABEL).join(" → ")}.</p>
      <Card>
        <ul className="-mx-4 divide-y divide-edge">
          {list.map((o) => {
            const r = orderRow(db, o);
            const sup = db.orgs.find((x) => x.id === o.supplierId)?.short;
            return (
              <li key={o.id} id={o.id} className="scroll-mt-32 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="tabular">{o.id}</b><span style={{ color: r.rooferColor }} className="font-medium">{r.roofer}</span><span className="text-mute">→ {sup}</span><StatusBadge s={o.status} />
                  {r.flags.map((f) => <Badge key={f} tone="amber">{f}</Badge>)}
                  <span className="ml-auto tabular text-sm">{gbp(r.value)}</span>
                </div>
                <div className="text-sm text-mute">{o.jobRef} · needed {dayLabel(o.neededBy)} · last update {when(o.updatedAt)} · {o.events.at(-1)?.text}</div>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
