import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { stockRows } from "@/lib/engine";
import { clock, dayLabel, dueLabel, num, ymd } from "@/lib/format";
import { townCoords } from "@/lib/geo";
import { inboundDeliveries } from "@/lib/biz/inbound";
import { MANUFACTURERS, NEARBY, inboundStage, manufacturerOf, STAGE_LABEL } from "@/lib/biz/manufacturers";
import { Badge, Card, Stat } from "@/components/ui";
import { againLine } from "@/lib/views";
import { OrderAgainButton } from "@/components/OrderAgainButton";
import { InboundTracker } from "@/components/biz/track/InboundTracker";

const miles = (a: [number, number], b: [number, number]) => {
  const R = 3958.8, rad = Math.PI / 180;
  const h = Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 1.25); // by road, roughly
};

export default async function Manufacturers() {
  const { db, org, user } = await requireMe("supplier");
  const now = clock();
  const inbound = await inboundDeliveries(db, org.id, now);
  const rows = stockRows(db, org.id, now);
  const tc = townCoords(org.town); // [lat, lng]
  const yard: [number, number] = tc ? [tc[1], tc[0]] : [-3.6, 55.07];
  const vendors = [...new Set(db.products.filter((p) => p.supplierId === org.id && p.active).map((p) => p.vendor))];
  const pos = db.purchaseOrders.filter((p) => p.supplierId === org.id);
  const cards = vendors.map((v) => {
    const m = manufacturerOf(v);
    const items = rows.filter((r) => r.product.vendor === v);
    const open = pos.filter((p) => p.vendor === v && p.status === "sent");
    const last = pos.filter((p) => p.vendor === v && p.status === "received").map((p) => p.receivedAt ?? "").sort().at(-1);
    return { v, m, items, low: items.filter((r) => r.status !== "ok"), open, last, lead: items.length ? Math.round(items.reduce((s, r) => s + r.product.leadDays, 0) / items.length) : 0, dist: m ? (m.mode === "sea" ? null : miles(m.pos, yard)) : null };
  }).sort((a, b) => b.open.length - a.open.length || (a.dist ?? 9999) - (b.dist ?? 9999));
  const weekOut = ymd(now + 7 * 86_400_000);
  const canUpdate = ["manager", "counter", "yard"].includes(user.role);

  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Manufacturers</h1>
      <p className="mb-4 max-w-3xl text-sm text-mute">Who {org.short} buys from, where their depot is, and every lorry on its way from them to your yard — what&apos;s on board, which bay it goes to, and which roofers&apos; orders are already waiting on it. When a manufacturer confirms or a lorry leaves, press the button on its card: the yard is told what to make room for, and waiting roofers are told their stock is on the way.</p>
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Manufacturers" value={vendors.length} sub={`${MANUFACTURERS.filter((m) => m.local).length + NEARBY.length} local to Dumfries & Galloway`} />
        <Stat label="Lorries on the road" value={inbound.filter((d) => d.stage === "on_the_way").length} tone={inbound.some((d) => d.stage === "on_the_way") ? "warn" : undefined} />
        <Stat label="Due in this week" value={inbound.filter((d) => d.stage === "on_the_way" || (d.stage !== "arrived" && (d.expectedAt ?? "9") <= weekOut)).length} />
        <Stat label="Items low or out" value={rows.filter((r) => r.status !== "ok").length} tone={rows.some((r) => r.status === "out") ? "bad" : "good"} href="/s/reorder" />
      </div>

      <h2 className="mb-2 text-xl font-bold">Coming in — live</h2>
      <div className="mb-8"><InboundTracker initial={inbound} canUpdate={canUpdate} yardName={org.short} /></div>

      <h2 className="mb-2 text-xl font-bold">Who you buy from</h2>
      <div className="mb-8 grid grid-cols-1 gap-3 md:grid-cols-2">
        {cards.map((c) => (
          <Card key={c.v} className="relative transition hover:border-brand hover:shadow-md" title={<span className="flex flex-wrap items-center gap-2"><span className="size-3 rounded-full" style={{ background: c.m?.color ?? "#64748b" }} /><Link href={`/s/manufacturers/${encodeURIComponent(c.v)}`} className="after:absolute after:inset-0 after:content-[''] hover:underline">{c.m?.name ?? c.v}</Link>{c.m?.local && <Badge tone="teal">Local</Badge>}{c.open.length > 0 && <Badge tone="blue">{c.open.length} on order</Badge>}</span>}>
            <p className="text-sm">{c.m?.makes ?? "—"}</p>
            <p className="mt-1 text-sm text-mute">📍 {c.m?.depot ?? "Depot not set — ask the manufacturer"}{c.m?.confirmed && c.m.source && <> · <a className="relative z-[1] text-brand underline" href={c.m.source} target="_blank" rel="noopener">source ↗</a></>}</p>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm sm:grid-cols-4">
              <div><dt className="text-xs text-mute">Distance</dt><dd className="font-semibold">{c.m?.mode === "sea" ? "Sea + road" : c.dist != null ? `~${num(c.dist)} mi` : "—"}</dd></div>
              <div><dt className="text-xs text-mute">Usual lead time</dt><dd className="font-semibold">{c.lead} days</dd></div>
              <div><dt className="text-xs text-mute">Items you stock</dt><dd className="font-semibold">{c.items.length}</dd></div>
              <div><dt className="text-xs text-mute">Low / out</dt><dd className={`font-semibold ${c.low.length ? "text-warn" : "text-good"}`}>{c.low.length}</dd></div>
            </dl>
            {c.open.length > 0 && (
              <ul className="mt-2 space-y-1 text-sm">
                {c.open.map((p) => <li key={p.id}><Link href="/s/deliveries#in" className="relative z-[1] font-semibold text-brand">{p.id}</Link> · {STAGE_LABEL[inboundStage(p)]} · {num(p.lines.reduce((s, l) => s + l.qty, 0))} units{p.expectedAt ? ` · ${dueLabel(p.expectedAt)}` : ""}</li>)}
              </ul>
            )}
            {c.low.length > 0 && (
              <div className="mt-2 flex flex-wrap items-start gap-2">
                <p className="min-w-0 flex-1 text-sm text-warn">Running low: {c.low.slice(0, 3).map((r) => r.product.name).join(", ")}{c.low.length > 3 ? ` +${c.low.length - 3}` : ""}</p>
                {canUpdate && <OrderAgainButton lines={c.low.map(againLine)} manager={user.role === "manager"} onOrder={c.low.reduce((s, r) => s + r.onOrder + r.drafted, 0)} label={c.low.every((r) => r.onOrder + r.drafted > 0) ? "Order more" : c.low.length > 1 ? `Order again (${c.low.length})` : undefined} compact />}
              </div>
            )}
            <div className="mt-2 flex items-center justify-between text-xs text-mute">
              <span>{c.last ? `Last delivery booked in ${dayLabel(c.last.slice(0, 10))}` : ""}</span>
              <span className="font-semibold text-brand">Details →</span>
            </div>
          </Card>
        ))}
      </div>

      <h2 className="mb-1 text-xl font-bold">Made in Dumfries &amp; Galloway — worth a call</h2>
      <p className="mb-3 max-w-3xl text-sm text-mute">Manufacturers on your doorstep you don&apos;t buy from yet. Shorter haulage usually means shorter lead times and fewer roofers left waiting.</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {NEARBY.map((m) => (
          <Card key={m.vendor} className="relative transition hover:border-brand hover:shadow-md" title={<span className="flex items-center gap-2"><span className="size-3 rounded-full" style={{ background: m.color }} /><Link href={`/s/manufacturers/${encodeURIComponent(m.vendor)}`} className="after:absolute after:inset-0 after:content-[''] hover:underline">{m.name}</Link><Badge tone="teal">~{num(miles(m.pos, yard))} mi</Badge></span>}>
            <p className="text-sm">{m.makes}</p>
            <p className="mt-1 text-sm text-mute">📍 {m.depot}{m.source && <> · <a className="relative z-[1] text-brand underline" href={m.source} target="_blank" rel="noopener">source ↗</a></>}</p>
            <p className="mt-2 text-sm">{m.why}</p>
          </Card>
        ))}
      </div>
    </>
  );
}
