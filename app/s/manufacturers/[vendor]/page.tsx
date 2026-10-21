import { seesMoney } from "@/lib/biz/common";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { stockRows } from "@/lib/engine";
import { clock, dayLabel, dueLabel, gbp, num } from "@/lib/format";
import { townCoords } from "@/lib/geo";
import { againLine } from "@/lib/views";
import { inboundStage, manufacturerOf, NEARBY, STAGE_LABEL } from "@/lib/biz/manufacturers";
import { Badge, Card, Empty, Stat, Table } from "@/components/ui";
import { OrderAgainButton } from "@/components/OrderAgainButton";

const roadMiles = (a: [number, number], b: [number, number]) => {
  const R = 3958.8, rad = Math.PI / 180;
  const h = Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 1.25);
};
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86_400_000);

/** One manufacturer: where they are, everything this yard buys from them, stock levels, deliveries and how reliable they've been. */
export default async function Manufacturer({ params }: { params: Promise<{ vendor: string }> }) {
  const raw = (await params).vendor;
  let vendor = raw;
  try { vendor = decodeURIComponent(raw); } catch { /* already decoded */ }
  const { db, org, user } = await requireMe("supplier");
  const now = clock();
  const near = NEARBY.find((x) => x.vendor === vendor);
  const m = manufacturerOf(vendor) ?? near;
  const nearbyWhy = near?.why;
  const rows = stockRows(db, org.id, now).filter((r) => r.product.vendor === vendor && r.product.active);
  if (!m && !rows.length) notFound();
  const tc = townCoords(org.town);
  const yard: [number, number] = tc ? [tc[1], tc[0]] : [-3.6, 55.07];
  const pos = db.purchaseOrders.filter((p) => p.supplierId === org.id && p.vendor === vendor);
  const open = pos.filter((p) => p.status === "sent" || p.status === "draft").sort((a, b) => (a.expectedAt ?? "9").localeCompare(b.expectedAt ?? "9"));
  const done = pos.filter((p) => p.status === "received").sort((a, b) => (b.receivedAt ?? "").localeCompare(a.receivedAt ?? ""));
  const dated = done.filter((p) => p.expectedAt && p.receivedAt);
  const onTime = dated.filter((p) => p.receivedAt!.slice(0, 10) <= p.expectedAt!).length;
  const short = done.filter((p) => p.lines.some((l) => (l.received ?? l.qty) < l.qty)).length;
  const low = rows.filter((r) => r.status !== "ok");
  const canOrder = ["manager", "counter", "yard"].includes(user.role);
  const manager = user.role === "manager";
  const name = (sku: string) => db.products.find((p) => p.sku === sku && p.supplierId === org.id);
  const stockValue = rows.reduce((s, r) => s + Math.max(0, r.onHand) * r.product.price, 0);

  return (
    <>
      <Link href="/s/manufacturers" className="inline-flex min-h-10 items-center text-sm text-brand">← Manufacturers</Link>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <span className="size-4 rounded-full" style={{ background: m?.color ?? "#64748b" }} />
        <h1 className="text-2xl font-bold">{m?.name ?? vendor}</h1>
        {m?.local && <Badge tone="teal">Local</Badge>}
        {m && !m.confirmed && <Badge tone="amber">Depot to confirm</Badge>}
      </div>
      <p className="mt-1 text-sm">{m?.makes ?? "—"}</p>
      <p className="mb-4 text-sm text-mute">📍 {m?.depot ?? "Depot not set — ask the manufacturer"}{m?.source && <> · <a className="text-brand underline" href={m.source} target="_blank" rel="noopener">source ↗</a></>}{m && <> · <a className="text-brand underline" target="_blank" rel="noopener" href={`https://www.google.com/maps/search/?api=1&query=${m.pos[1]},${m.pos[0]}`}>map ↗</a></>}</p>

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Distance" value={m?.mode === "sea" ? "Sea + road" : m ? `~${num(roadMiles(m.pos, yard))} mi` : "—"} />
        <Stat label="Items you stock" value={rows.length} sub={seesMoney(user.role) ? `${gbp(stockValue)} in the yard at trade price` : "from this manufacturer"} />
        <Stat label="Low / out" value={low.length} tone={low.some((r) => r.status === "out") ? "bad" : low.length ? "warn" : "good"} />
        <Stat label="On order" value={open.filter((p) => p.status === "sent").length} sub={`${num(open.filter((p) => p.status === "sent").reduce((s, p) => s + p.lines.reduce((t, l) => t + l.qty, 0), 0))} units`} href="/s/deliveries#in" />
        <Stat label="On time" value={dated.length ? `${Math.round((onTime / dated.length) * 100)}%` : "—"} sub={dated.length ? `${dated.length} deliveries` : "no deliveries yet"} tone={dated.length && onTime / dated.length < 0.8 ? "warn" : undefined} />
        <Stat label="Short deliveries" value={short} tone={short ? "warn" : "good"} />
      </div>

      {low.length > 0 && canOrder && (
        <div className="mb-5 flex flex-wrap items-start gap-3 rounded-xl border border-amber-300 bg-warn-tint/70 p-3">
          <p className="min-w-0 flex-1 text-sm"><b className="text-warn">{low.length} item{low.length === 1 ? "" : "s"} running low</b> from {m?.name ?? vendor}: {low.map((r) => r.product.name).join(", ")}.</p>
          <OrderAgainButton lines={low.map(againLine)} manager={manager} onOrder={low.reduce((s, r) => s + r.onOrder + r.drafted, 0)} label={low.every((r) => r.onOrder + r.drafted > 0) ? "Order more" : `Order all ${low.length} again`} />
        </div>
      )}

      <Card title={`What you buy from ${m?.name ?? vendor}`} className="mb-5">
        {rows.length ? (
          <>
            <ul className="-mx-4 divide-y divide-edge text-sm lg:hidden">
              {rows.map((r) => (
                <li key={r.product.sku} className={`px-4 py-3 ${r.status === "out" ? "bg-bad-tint/60" : r.status === "low" ? "bg-warn-tint/70" : ""}`}>
                  <Link href={`/s/stock/${r.product.sku}`} className="block">
                    <span className="mr-2 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">{r.product.sku}</span><b>{r.product.name}</b>
                    <span className="mt-1 block text-xs text-mute">{r.product.location} · {num(r.available)} left · reorder at {num(r.reorderPoint)}{r.onOrder ? ` · ${num(r.onOrder)} coming` : ""} · {r.product.leadDays} days lead</span>
                  </Link>
                  {canOrder && <div className="mt-2"><OrderAgainButton lines={[againLine(r)]} manager={manager} onOrder={r.onOrder + r.drafted} label={r.status === "ok" ? "Order more" : undefined} compact /></div>}
                </li>
              ))}
            </ul>
            <div className="hidden lg:block">
              <Table head={["Code", "Item", "Bay", "Left", "Reorder at", "Coming", "Lead", ...(seesMoney(user.role) ? ["Price"] : []), ""]}>
                {rows.map((r) => (
                  <tr key={r.product.sku} className={r.status === "out" ? "bg-bad-tint/60" : r.status === "low" ? "bg-warn-tint/70" : ""}>
                    <td className="px-4 py-2.5"><span className="whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs font-semibold text-white">{r.product.sku}</span></td>
                    <td className="px-4 py-2.5"><Link href={`/s/stock/${r.product.sku}`} className="font-medium hover:text-brand">{r.product.name}</Link>{r.status !== "ok" && <div><Badge tone={r.status === "out" ? "red" : "amber"}>{r.status === "out" ? "Out" : "Low"}</Badge></div>}</td>
                    <td className="px-4 py-2.5 text-mute">{r.product.location}</td>
                    <td className={`px-4 py-2.5 font-semibold tabular ${r.status === "out" ? "text-bad" : r.status === "low" ? "text-warn" : ""}`}>{num(r.available)}</td>
                    <td className="px-4 py-2.5 tabular">{num(r.reorderPoint)}</td>
                    <td className="px-4 py-2.5 tabular">{r.onOrder ? num(r.onOrder) : r.drafted ? `${num(r.drafted)} draft` : "—"}</td>
                    <td className="px-4 py-2.5 tabular">{r.product.leadDays} d</td>
                    {seesMoney(user.role) && <td className="px-4 py-2.5 tabular">{gbp(r.product.price)}</td>}
                    <td className="px-4 py-2.5">{canOrder && <OrderAgainButton lines={[againLine(r)]} manager={manager} onOrder={r.onOrder + r.drafted} label={r.status === "ok" ? "Order more" : undefined} compact />}</td>
                  </tr>
                ))}
              </Table>
            </div>
          </>
        ) : <Empty>You don&apos;t buy from {m?.name ?? vendor} yet.{nearbyWhy ? ` ${nearbyWhy}` : ""}</Empty>}
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title={`Open orders (${open.length})`} action={<Link href="/s/manufacturers" className="inline-flex min-h-10 items-center text-sm font-semibold text-brand">Live map →</Link>}>
          {open.length ? (
            <ul className="-mx-4 divide-y divide-edge text-sm">
              {open.map((p) => (
                <li key={p.id} className="px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2"><b>{p.id}</b><Badge tone={p.status === "draft" ? "gray" : p.stage === "on_the_way" ? "amber" : p.stage === "confirmed" ? "teal" : "blue"}>{STAGE_LABEL[inboundStage(p)]}</Badge><span className="ml-auto text-mute">{p.expectedAt ? `${dueLabel(p.expectedAt)}` : ""}</span></div>
                  <div className="text-mute">{p.lines.map((l) => `${num(l.qty)} ${name(l.sku)?.name ?? l.sku}`).join(" · ")}</div>
                  {p.status === "draft" && manager && <Link href="/s/reorder" className="text-sm font-semibold text-brand">Approve & order →</Link>}
                </li>
              ))}
            </ul>
          ) : <Empty>Nothing on order.</Empty>}
        </Card>
        <Card title="Delivery history">
          {done.length ? (
            <ul className="-mx-4 divide-y divide-edge text-sm">
              {done.slice(0, 12).map((p) => {
                const late = p.expectedAt && p.receivedAt ? daysBetween(p.expectedAt, p.receivedAt) : 0;
                const shortBy = p.lines.filter((l) => (l.received ?? l.qty) < l.qty);
                return (
                  <li key={p.id} className="px-4 py-2.5">
                    <div className="flex flex-wrap items-center gap-2"><b>{p.id}</b><span className="text-mute">booked in {p.receivedAt ? dayLabel(p.receivedAt.slice(0, 10)) : "—"}</span>
                      {!p.expectedAt ? null : late > 0 ? <Badge tone="amber">{late} day{late === 1 ? "" : "s"} late</Badge> : <Badge tone="green">On time</Badge>}
                      {shortBy.length > 0 && <Badge tone="red">Short</Badge>}
                    </div>
                    <div className="text-mute">{p.lines.map((l) => `${num(l.received ?? l.qty)}${(l.received ?? l.qty) < l.qty ? ` of ${num(l.qty)}` : ""} ${name(l.sku)?.name ?? l.sku}`).join(" · ")}</div>
                  </li>
                );
              })}
            </ul>
          ) : <Empty>No deliveries booked in from them yet.</Empty>}
        </Card>
      </div>
    </>
  );
}
