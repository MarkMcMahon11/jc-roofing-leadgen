import Link from "next/link";
import { Badge, Empty, StatusBadge } from "./ui";
import type { OrderRow } from "@/lib/views";
import { dayLabel, gbp, orderedAt, WINDOW } from "@/lib/format";

export function OrderList({ rows, base, showRoofer = true, empty = "No orders here.", hidePrices = true }: { rows: OrderRow[]; base: string; showRoofer?: boolean; empty?: string; hidePrices?: boolean /* prices hidden unless the viewer is the owner */ }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <ul className="-mx-4 divide-y divide-edge">
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={`${base}/${r.id}`} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-3 hover:bg-slate-50">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold tabular">{r.id}</span>
                {showRoofer ? <span className="text-sm font-medium" style={{ color: r.rooferColor }}>{r.roofer}</span> : <span className="text-sm font-medium" style={{ color: r.supplierColor }}>{r.supplier}</span>}
                <StatusBadge s={r.status} />
                {r.channel !== "app" && <Badge>{r.channel}</Badge>}
                {r.flags.map((f) => <Badge key={f} tone={f.startsWith("Problem") || f.startsWith("Not accepted") ? "red" : "amber"}>{f}</Badge>)}
              </div>
              <div className="mt-0.5 truncate text-sm text-mute">{r.jobRef} · {r.fulfilment === "collect" ? "Collect" : r.site}</div>
              <div className="mt-0.5 text-xs text-mute"><time dateTime={r.createdAt} className="font-medium tabular text-ink/80">Ordered {orderedAt(r.createdAt)}</time>{r.placedByName ? ` · by ${r.placedByName}` : ""}{r.pickerName ? ` · 👷 ${r.pickerName}` : ""}{r.driverName ? ` · 🚚 ${r.driverName}` : ""}</div>
            </div>
            <div className="shrink-0 text-right text-sm">
              <div className="font-medium">{["delivered", "collected", "cancelled"].includes(r.status) ? `Needed ${r.neededBy.slice(8)}/${r.neededBy.slice(5, 7)}` : `${dayLabel(r.neededBy)} · ${WINDOW[r.window]}`}</div>
              <div className="text-mute tabular">{r.lines} items{hidePrices ? "" : ` · ${gbp(r.value)}`}</div>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
