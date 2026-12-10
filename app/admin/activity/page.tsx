import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { userName } from "@/lib/views";
import { clock, when } from "@/lib/format";
import { Card } from "@/components/ui";

export default async function Activity() {
  const { db } = await requireMe("platform");
  const since = new Date(clock() - 14 * 86_400_000).toISOString(); // last two weeks only, so the page stays fast as history grows
  const items = [
    ...db.orders.filter((o) => o.updatedAt >= since).flatMap((o) => o.events.map((e) => ({ at: e.at, who: userName(db, e.by), text: `${o.id} · ${e.text}`, href: `/admin/orders#${o.id}` }))),
    ...db.movements.filter((m) => m.at >= since && m.kind !== "dispatch" && m.kind !== "opening").map((m) => ({ at: m.at, who: userName(db, m.by), text: `Stock ${m.kind}: ${m.qty > 0 ? "+" : ""}${m.qty} ${db.products.find((p) => p.sku === m.sku)?.name ?? m.sku}${m.note ? ` (${m.note})` : ""}`, href: "" })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200);
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">All activity</h1>
      <Card>
        <ol className="-mx-4 divide-y divide-edge text-sm">
          {items.map((i, k) => (
            <li key={k} className="flex flex-wrap gap-x-3 px-4 py-2.5">
              <span className="w-32 shrink-0 text-mute">{when(i.at)}</span>
              <span className="min-w-0 flex-1">{i.href ? <Link href={i.href} className="hover:text-brand">{i.text}</Link> : i.text}</span>
              <span className="text-mute">{i.who}</span>
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}
