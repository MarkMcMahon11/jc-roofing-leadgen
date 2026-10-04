import Link from "next/link";
import { clock } from "@/lib/format";
import { requireMe } from "@/lib/auth";
import { stockRows } from "@/lib/engine";
import { elsewhere } from "@/lib/views";
import { milesLabel } from "@/lib/geo";
import { num } from "@/lib/format";
import { Badge, Card, Table } from "@/components/ui";

export default async function Stock({ searchParams }: { searchParams: Promise<{ q?: string; f?: string }> }) {
  const { db, org } = await requireMe("supplier");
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
        <Table head={["Code", "Item", "In yard", "Reserved", "Left", "On its way", "To buy", "Days left"]}>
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
                <td className="px-4 py-2.5 tabular">{r.onOrder ? <Link href="/s/incoming" className="text-blue-800">{num(r.onOrder)}</Link> : "—"}</td>
                <td className="px-4 py-2.5">{r.drafted > 0 ? <Link href="/s/reorder"><Badge tone="amber">{num(r.drafted)} · approve</Badge></Link> : r.suggestQty > 0 ? <Badge tone="red">{num(r.suggestQty)}</Badge> : need && r.onOrder ? <Badge tone="blue">covered</Badge> : <span className="text-mute">—</span>}</td>
                <td className="px-4 py-2.5 tabular">{r.coverDays === null ? "—" : Math.max(0, Math.floor(r.coverDays))}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
