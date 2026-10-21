import { seesMoney } from "@/lib/biz/common";
import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { orderRow } from "@/lib/views";
import { OPEN } from "@/lib/engine";
import { Card, btnPrimary } from "@/components/ui";
import { OrderList } from "@/components/OrderList";

export default async function RooferOrders() {
  const { db, org, user } = await requireMe("roofer");
  const mine = db.orders.filter((o) => o.rooferId === org.id);
  const open = mine.filter((o) => OPEN.includes(o.status)).sort((a, b) => a.neededBy.localeCompare(b.neededBy)).map((o) => orderRow(db, o));
  const past = mine.filter((o) => !OPEN.includes(o.status)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 50).map((o) => orderRow(db, o));
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Orders</h1>
        <Link href="/r/orders/new" className={btnPrimary}>+ New order</Link>
      </div>
      <Card title={`Open (${open.length})`}><OrderList hidePrices={!seesMoney(user.role)} rows={open} base="/r/orders" showRoofer={false} empty="No open orders." /></Card>
      <Card title="Past orders" className="mt-5"><OrderList hidePrices={!seesMoney(user.role)} rows={past} base="/r/orders" showRoofer={false} /></Card>
    </>
  );
}
