import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { canManage, seesMoney } from "@/lib/biz/common";
import { clock } from "@/lib/format";
import { materialsPlan, networkCatalog, siteLines, siteStatus, suggestedPlan, withoutPrices } from "@/lib/biz/sitematerials";
import { MaterialsEditor } from "@/components/biz/MaterialsEditor";
import { Card } from "@/components/ui";
import { RestockPanel } from "@/components/biz/RestockPanel";
import { SiteMaterialsTable } from "@/components/biz/SiteMaterials";

/** Where "site running low" notifications land: the order is already filled in — approve delivery and it's sent. */
export default async function Restock({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, org, user } = await requireMe("roofer");
  const job = db.jobs.find((j) => j.id === id && j.rooferId === org.id);
  if (!job) notFound();
  const found = siteStatus(db, org, job.id, clock());
  const st = found && !seesMoney(user.role) ? withoutPrices(found) : found;
  const lines = siteLines(db, job);
  return (
    <>
      <Link href={`/r/jobs/${job.id}`} className="inline-flex min-h-10 items-center text-sm text-brand">← {job.ref} {job.title}</Link>
      <h1 className="mt-1 text-2xl font-bold">Materials for {job.ref} · {job.address}</h1>
      <p className="mb-4 text-sm text-mute">What this job needs, what&apos;s already on site or on its way, and what to send. The order is filled in for you from your trusted supplier (or the nearest with stock) — check it and approve.</p>
      {st ? <div className="mb-5 max-w-2xl"><RestockPanel s={st} canApprove={canManage(user.role)} showPrices={seesMoney(user.role)} /></div>
        : <p className="mb-5 rounded-xl border border-green-300 bg-good-tint px-4 py-3 font-semibold text-good">✓ This site has everything it needs — delivered or on the way.</p>}
      <Card title="Materials list for the whole job">
        <SiteMaterialsTable lines={lines} />
        {canManage(user.role) && job.status !== "complete" && job.status !== "cancelled" && <MaterialsEditor jobId={job.id} current={materialsPlan(job)} suggested={suggestedPlan(job)} catalog={networkCatalog(db)} custom={!!job.materials?.length} by={job.materialsBy?.name} />}
      </Card>
    </>
  );
}
