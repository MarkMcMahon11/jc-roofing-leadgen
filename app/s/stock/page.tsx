import Link from "next/link";
import { clock } from "@/lib/format";
import { requireMe } from "@/lib/auth";
import { stockRows } from "@/lib/engine";
import { againLine, elsewhere } from "@/lib/views";
import { OrderAgainButton } from "@/components/OrderAgainButton";
import { milesLabel } from "@/lib/geo";
import { num } from "@/lib/format";
import { Badge, Card, Table } from "@/components/ui";

export default async function Stock({ searchParams }: { searchParams: Promise<{ q?: string; f?: string }> }) {
  const { db, org, user } = await requireMe("supplier");
  const canOrder = ["manager", "counter", "yard"].includes(user.role);
  const { q = "", f = "all" } = await searchParams;
  const rows = stockRows(db, org.id, clock())
    .filter((r) => (f === "low" ? r.status !== "ok" : true) && (!q || `${r.product.name} ${r.product.sku} ${r.product.location}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => a.product.category.localeCompare(b.product.category) || a.product.name.localeCompare(b.product.name));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Yard stock</h1>
        <form className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
          <input name="q" defaultValue={q} placeholder="Search item, code, bay" className="min-h-10 w-full rounded-lg sm:w-52 border border-slate-400 bg-white px-3 text-sm" />
          <select name="f" defaultValue={f} className="min-h-10 rounded-lg border border-slate-400 bg-white px-2 text-sm"><option value="all">All items</option><option value="low">Low / out only</option></select>
          <button className="min-h-10 rounded-lg border border-edge bg-white px-3 text-sm font-semibold">Go</button>
        </form>
      </div>
      <Card>
        <p className="mb-3 text-xs text-mute"><b>Left</b> = in the yard minus what&apos;s promised to open orders. <b>To buy</b> = already on a purchase order waiting for you to approve. Highlighted rows are at or below their reorder point. Search by code or name.</p>
        {/* Phones: one card per item */}
        <ul className="-mx-4 divide-y divide-edge sm:hidden">
          {rows.map((r) => {
            const need = r.status !== "ok";
            return (
              <li key={r.product.sku} className={need ? (r.status === "out" ? "bg-bad-tint/60" : "bg-warn-tint/70") : ""}>
                <Link href={`/s/stock/${r.product.sku}`} className="block px-4 py-3">
                  <div className="flex items-start gap-2">
                    <span className="whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">{r.product.sku}</span>
                    <span className="min-w-0 flex-1 font-medium">{r.product.name}</span>
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-2 text-xs">
                    <span><span className="block text-mute">In yard</span><b className="tabular">{num(r.onHand)}</b></span>
                    <span><span className="block text-mute">Left</span><b className={`tabular ${r.status === "out" ? "text-bad" : need ? "text-warn" : ""}`}>{num(r.available)}</b></span>
                    <span><span className="block text-mute">To buy</span><b className="tabular">{r.drafted > 0 ? `${num(r.drafted)} (approve)` : r.onOrder ? `${num(r.onOrder)} coming` : "—"}</b></span>
                  </div>
                  {need && (() => { const alt = elsewhere(db, org, r.product.sku)[0]; return alt ? <div className="mt-1 text-xs font-medium text-good">In stock at {alt.short} ({milesLabel(alt.miles)})</div> : null; })()}
                </Link>
                {need && canOrder && <div className="px-4 pb-3"><OrderAgainButton lines={[againLine(r)]} manager={user.role === "manager"} onOrder={r.onOrder + r.drafted} /></div>}
              </li>
            );
          })}
        </ul>
        <div className="hidden sm:block">
        <Table head={["Code", "Item", "In yard", "Reserved", "Left", "On its way", "To buy", "Days left", ""]}>
          {rows.map((r) => {
            const need = r.status !== "ok";
            return (
              <tr key={r.product.sku} className={need ? (r.status === "out" ? "bg-bad-tint/60" : "bg-warn-tint/70") : "hover:bg-slate-50"}>
                <td className="px-4 py-2.5"><Link href={`/s/stock/${r.product.sku}`} className="whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs font-semibold text-white">{r.product.sku}</Link></td>
                <td className="px-4 py-2.5"><Link href={`/s/stock/${r.product.sku}`} className="font-medium text-ink hover:text-brand">{r.product.name}</Link><div className="text-xs text-mute">{r.product.location} · {r.product.vendor}</div>
                  {need && (() => { const alt = elsewhere(db, org, r.product.sku).slice(0, 2); return alt.length ? <div className="mt-0.5 text-xs font-medium text-good">In stock nearby: {alt.map((a) => `${a.short} (${milesLabel(a.miles)})`).join(", ")}</div> : <div className="mt-0.5 text-xs text-bad">No other yard on the network has it</div>; })()}</td>
                <td className="px-4 py-2.5 tabular">{num(r.onHand)}</td>
                <td className="px-4 py-2.5 tabular text-mute">{r.reserved ? num(r.reserved) : "—"}</td>
                <td className={`px-4 py-2.5 font-semibold tabular ${r.status === "out" ? "text-bad" : need ? "text-warn" : ""}`}>{num(r.available)}</td>
                <td className="px-4 py-2.5 tabular">{r.onOrder ? <Link href="/s/deliveries#in" className="text-blue-800">{num(r.onOrder)}</Link> : "—"}</td>
                <td className="px-4 py-2.5">{r.drafted > 0 ? <Link href="/s/reorder"><Badge tone="amber">{num(r.drafted)} · approve</Badge></Link> : r.suggestQty > 0 ? <Badge tone="red">{num(r.suggestQty)}</Badge> : need && r.onOrder ? <Badge tone="blue">covered</Badge> : <span className="text-mute">—</span>}</td>
                <td className="px-4 py-2.5 tabular">{r.coverDays === null ? "—" : Math.max(0, Math.floor(r.coverDays))}</td>
                <td className="px-4 py-2.5">{need && canOrder && <OrderAgainButton lines={[againLine(r)]} manager={user.role === "manager"} onOrder={r.onOrder + r.drafted} compact />}</td>
              </tr>
            );
          })}
        </Table>
        </div>
      </Card>
    </>
  );
}
