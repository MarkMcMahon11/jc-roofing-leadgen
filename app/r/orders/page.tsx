import { canManage, seesMoney } from "@/lib/biz/common";
import { OutsideOrders } from "@/components/biz/outside/OutsideOrders";
import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { orderRow } from "@/lib/views";
import { OPEN } from "@/lib/engine";
import { clock } from "@/lib/format";
import { Card, btnPrimary } from "@/components/ui";
import { OrderList } from "@/components/OrderList";

export default async function RooferOrders({ searchParams }: { searchParams: Promise<{ held?: string; sent?: string }> }) {
  const { db, org, user } = await requireMe("roofer");
  const sp = await searchParams;
  const justHeld = sp.held;
  const outside = db.outsideOrders.filter((o) => o.rooferId === org.id).sort((a, b) => Number(b.status === "sent" || b.status === "confirmed" || b.status === "declined") - Number(a.status === "sent" || a.status === "confirmed" || a.status === "declined") || b.createdAt.localeCompare(a.createdAt)).slice(0, 40);
  // Orders waiting for the owner's OK (Money watch): staff see their own, the owner sees all and decides in Money watch
  const held = db.heldOrders.filter((h) => h.rooferId === org.id && (h.status === "waiting" || clock() - Date.parse(h.decidedAt ?? h.at) < 3 * 86_400_000) && (user.role === "owner" || h.by === user.id)).reverse();
  const mine = db.orders.filter((o) => o.rooferId === org.id);
  const open = mine.filter((o) => OPEN.includes(o.status)).sort((a, b) => a.neededBy.localeCompare(b.neededBy)).map((o) => orderRow(db, o));
  const past = mine.filter((o) => !OPEN.includes(o.status)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 50).map((o) => orderRow(db, o));
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Orders</h1>
        <Link href="/r/orders/new" className={btnPrimary}>+ New order</Link>
      </div>
      {sp.sent && <p className="mb-4 rounded-xl bg-good-tint p-3 text-sm font-semibold text-good" role="status">✓ Sent. You&apos;ll be told as soon as they confirm the delivery date.</p>}
      {justHeld && <p className="mb-4 rounded-xl p-3 text-sm font-semibold" style={{ background: "#fef3c7", color: "#78350f" }} role="status">🛡️ Sent to the owner to OK first (big order or a likely repeat). It goes to the supplier the moment they approve — you&apos;ll be told.</p>}
      {[["Waiting for the owner's OK", held.filter((h) => h.status === "waiting")], ["Recently decided by the owner", held.filter((h) => h.status !== "waiting")]].map(([title, list]) => (list as typeof held).length > 0 && (
        <Card key={title as string} title={title as string} className="mb-5">
          <ul className="-mx-4 divide-y divide-edge/60 text-sm">
            {(list as typeof held).map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5">
                <b>{h.order.jobRef}</b>
                <span className="text-mute">{h.order.lines.length} item{h.order.lines.length === 1 ? "" : "s"} · {db.orgs.find((o) => o.id === h.supplierId)?.short} · {h.reasons.join(" · ").replace(/£[\d,]+/g, "a set amount")}</span>
                <span className="ml-auto">{h.status === "waiting" ? <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: "#fef3c7", color: "#78350f" }}>Waiting for the owner</span> : h.status === "approved" ? <Link href={`/r/orders/${h.orderId}`} className="inline-flex min-h-10 items-center font-semibold text-good">✓ Approved → {h.orderId}</Link> : <span className="text-xs font-semibold text-bad">Not sent: {h.reason}</span>}</span>
                {user.role === "owner" && h.status === "waiting" && <Link href="/r/money/watch" className="inline-flex min-h-10 items-center font-semibold text-brand">Decide →</Link>}
              </li>
            ))}
          </ul>
        </Card>
      ))}
      <Card title={`Open (${open.length})`}><OrderList hidePrices={!seesMoney(user.role)} rows={open} base="/r/orders" showRoofer={false} empty="No open orders." /></Card>
      <Card title="Past orders" className="mt-5"><OrderList hidePrices={!seesMoney(user.role)} rows={past} base="/r/orders" showRoofer={false} /></Card>
      <section id="outside" className="mt-5 scroll-mt-20">
        <Card title={`Other suppliers (not on the network)${outside.length ? ` · ${outside.length}` : ""}`} action={canManage(user.role) ? <Link href="/r/orders/outside" className="text-sm font-semibold text-brand">+ Order from another supplier</Link> : undefined}>
          <OutsideOrders db={db} orders={outside} manage={canManage(user.role)} />
        </Card>
      </section>
    </>
  );
}
