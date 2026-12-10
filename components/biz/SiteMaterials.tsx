import type { SiteLine } from "@/lib/biz/sitematerials";

const n = (x: number) => x.toLocaleString("en-GB");

/** Needed vs delivered vs on the way for every item on the job's materials list. */
export function SiteMaterialsTable({ lines }: { lines: SiteLine[] }) {
  if (!lines.length) return <p className="text-sm text-mute">No materials list for this job type yet.</p>;
  return (
    <div className="-mx-4 overflow-x-auto">
      <table className="w-full min-w-[30rem] text-sm">
        <thead><tr className="text-left text-xs uppercase tracking-wide text-mute"><th className="px-4 py-2">Item</th><th className="px-2 py-2 text-right">Job needs</th><th className="px-2 py-2 text-right">Delivered</th><th className="px-2 py-2 text-right">On the way</th><th className="px-4 py-2 text-right">Still needed</th></tr></thead>
        <tbody className="divide-y divide-edge">
          {lines.map((l) => (
            <tr key={l.sku} className={l.short ? "bg-warn-tint/50" : ""}>
              <td className="px-4 py-2"><span className="mr-2 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">{l.sku}</span>{l.name}</td>
              <td className="px-2 py-2 text-right tabular">{n(l.needed)} <span className="text-mute">{l.unit}{l.needed === 1 || l.unit.endsWith("s") || ["kg", "g", "m", "mm", "ml", "l"].includes(l.unit) ? "" : "s"}</span></td>
              <td className="px-2 py-2 text-right tabular">{n(l.delivered)}</td>
              <td className="px-2 py-2 text-right tabular">{l.coming ? n(l.coming) : "—"}</td>
              <td className={`px-4 py-2 text-right font-semibold tabular ${l.short ? "text-bad" : "text-good"}`}>{l.short ? n(l.short) : "✓ covered"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
