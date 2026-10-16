import Link from "next/link";
import type { SiteStatus } from "@/lib/biz/sitematerials";
import { Card } from "@/components/ui";
import { RestockPanel } from "./RestockPanel";

/** Dashboard: every site running low, each with its filled-in order and an Approve delivery button. */
export function SitesLowCard({ sites, canApprove, showPrices }: { sites: SiteStatus[]; canApprove: boolean; showPrices: boolean }) {
  if (!sites.length) return null;
  return (
    <Card title={`⚠ Sites running low on materials (${sites.length})`} className="mb-5" action={<Link href="/r/jobs" className="inline-flex min-h-10 items-center text-sm font-semibold text-brand">Job map →</Link>}>
      <ul className="space-y-3">
        {sites.map((s) => (
          <li key={s.jobId}>
            <Link href={`/r/jobs/${s.jobId}/restock`} className="mb-1 flex flex-wrap items-baseline gap-x-2 text-sm"><b>{s.ref}</b><span>{s.title}</span><span className="text-mute">· {s.address}</span></Link>
            <RestockPanel s={s} canApprove={canApprove} compact showPrices={showPrices} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
