import Link from "next/link";
import type { CustomerSite } from "@/lib/biz/sitematerials";
import { nudgeRoofer } from "@/lib/biz/sitematerials-actions";
import { ActButton } from "@/components/ActButton";
import { Badge, Card, btnGhost } from "@/components/ui";
import { dueLabel } from "@/lib/format";

const n = (x: number) => x.toLocaleString("en-GB");

/** Supplier dashboard: customers' sites running low on things this yard sells — orders about to arrive. */
export function CustomerSitesCard({ sites, canNudge }: { sites: CustomerSite[]; canNudge: boolean }) {
  if (!sites.length) return null;
  return (
    <Card title={`🏗 Customer sites running low (${sites.length})`} className="mb-5">
      <p className="-mt-1 mb-2 text-sm text-mute">These roofers&apos; sites are short of things you sell. Their order is already filled in and waiting for them to approve — have the stock ready.</p>
      <ul className="-mx-4 divide-y divide-edge text-sm">
        {sites.slice(0, 8).map((s) => (
          <li key={s.jobId} className="flex flex-wrap items-start gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 basis-60">
              <p className="flex flex-wrap items-center gap-2"><b style={{ color: s.color }}>{s.roofer}</b>{s.trusted && <Badge tone="teal">★ trusted</Badge>}<span>{s.ref} {s.title} · {s.town}</span>{s.onSite ? <Badge tone="red">on site now</Badge> : s.urgent && s.startDate ? <Badge tone="amber">starts {dueLabel(s.startDate).replace(/^due /, "")}</Badge> : null}</p>
              <ul className="mt-1 space-y-0.5">
                {s.items.map((i) => <li key={i.sku}><b className="tabular">{n(i.short)}</b> {i.name} <span className={i.inYard >= i.short ? "text-good" : "text-warn"}>· {n(i.inYard)} left in your yard{i.inYard < i.short ? " — not enough" : ""}</span></li>)}
              </ul>
              <p className="mt-0.5 text-xs text-mute">Wanted {dueLabel(s.neededBy)} · <Link href="/s/stock" className="inline-flex min-h-10 items-center font-semibold text-brand underline">Check stock →</Link></p>
            </div>
            {canNudge && <ActButton action={nudgeRoofer.bind(null, s.jobId)} className={`${btnGhost} shrink-0`}>Remind them to approve</ActButton>}
          </li>
        ))}
      </ul>
    </Card>
  );
}
