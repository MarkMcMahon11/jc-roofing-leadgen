import { seesMoney } from "@/lib/biz/common";
import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { orderRow } from "@/lib/views";
import { Card, btnPrimary } from "@/components/ui";
import { OrderList } from "@/components/OrderList";
import type { OrderStatus } from "@/lib/types";

const COLS: { title: string; s: OrderStatus[] }[] = [
  { title: "New", s: ["submitted"] },
  { title: "To pick", s: ["accepted", "picking"] },
  { title: "Ready", s: ["ready"] },
  { title: "Out for delivery", s: ["dispatched"] },
];

export default async function Board({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { db, org, user } = await requireMe("supplier");
  const q = ((await searchParams).q ?? "").trim().toLowerCase();
  const mine = db.orders.filter((o) => o.supplierId === org.id);
  const match = (o: (typeof mine)[number]) => !q || [o.id, o.jobRef, o.siteAddress, db.orgs.find((x) => x.id === o.rooferId)?.name ?? ""].some((s) => s.toLowerCase().includes(q));
  const col = (s: OrderStatus[]) => mine.filter((o) => s.includes(o.status) && match(o)).sort((a, b) => a.neededBy.localeCompare(b.neededBy)).map((o) => orderRow(db, o));
  const done = mine.filter((o) => ["delivered", "collected", "cancelled"].includes(o.status) && match(o)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 40).map((o) => orderRow(db, o));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Orders</h1>
        <form className="flex w-full gap-2 sm:ml-auto sm:w-auto"><input name="q" defaultValue={q} placeholder="Search order, job, site, roofer" className="min-h-10 w-full rounded-lg sm:w-56 border border-slate-400 bg-white px-3 text-sm" /></form>
        {(user.role === "manager" || user.role === "counter") && <Link href="/s/orders/new" className={btnPrimary}>+ Phone order</Link>}
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {COLS.map((c) => {
          const rows = col(c.s);
          return <Card key={c.title} title={`${c.title} (${rows.length})`}><OrderList hidePrices={!seesMoney(user.role)} rows={rows} base="/s/orders" empty="None." /></Card>;
        })}
      </div>
      <Card title="Recently completed" className="mt-5"><OrderList hidePrices={!seesMoney(user.role)} rows={done} base="/s/orders" empty="None yet." /></Card>
    </>
  );
}
