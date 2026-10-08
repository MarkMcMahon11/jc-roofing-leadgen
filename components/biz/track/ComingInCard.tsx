import Link from "next/link";
import type { Db, Org } from "@/lib/types";
import { dayLabel, num } from "@/lib/format";
import { inboundStage, manufacturerOf, STAGE_LABEL } from "@/lib/biz/manufacturers";
import { Badge, Card, Empty } from "@/components/ui";

/** Dashboard card: what's coming in from manufacturers, lorries on the road first. */
export function ComingInCard({ db, org, className = "" }: { db: Db; org: Org; className?: string }) {
  const rank = { on_the_way: 0, confirmed: 1, ordered: 2 } as Record<string, number>;
  const pos = db.purchaseOrders.filter((p) => p.supplierId === org.id && p.status === "sent")
    .sort((a, b) => (rank[a.stage ?? "ordered"] - rank[b.stage ?? "ordered"]) || (a.expectedAt ?? "9").localeCompare(b.expectedAt ?? "9"));
  return (
    <Card title="Coming in from manufacturers" className={className} action={<Link href="/s/manufacturers" className="inline-flex min-h-10 items-center whitespace-nowrap text-sm font-semibold text-brand">Live map →</Link>}>
      {pos.length ? (
        <ul className="-mx-4 divide-y divide-edge text-sm">
          {pos.slice(0, 6).map((p) => {
            const m = manufacturerOf(p.vendor);
            const first = db.products.find((x) => x.sku === p.lines[0]?.sku && x.supplierId === org.id);
            return (
              <li key={p.id} className="px-4 py-2.5">
                <Link href="/s/deliveries#in" className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block font-medium"><span style={{ color: m?.color }}>{m?.name ?? p.vendor}</span> · <span className="whitespace-nowrap">{p.id}</span></span>
                    <span className="block truncate text-mute">{num(p.lines[0]?.qty ?? 0)} {first?.unit ?? ""}s {first?.name ?? ""}{p.lines.length > 1 ? ` +${p.lines.length - 1} more` : ""}{p.expectedAt ? ` · due ${dayLabel(p.expectedAt)}` : ""}</span>
                  </span>
                  <Badge tone={p.stage === "on_the_way" ? "amber" : p.stage === "confirmed" ? "teal" : "gray"}>{p.stage === "on_the_way" ? "🚛 " : ""}{STAGE_LABEL[inboundStage(p)]}</Badge>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : <Empty>Nothing on order from manufacturers.</Empty>}
    </Card>
  );
}
