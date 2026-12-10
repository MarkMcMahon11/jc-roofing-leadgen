import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getDb } from "@/lib/store";
import { clock } from "@/lib/format";
import { jobTypeLabel } from "@/lib/biz/marketplace";
import { groupsForJob, optionsFor, supplierRows } from "@/lib/biz/homechoices";
import { findMe } from "@/lib/biz/homeowner";
import { HomeShell } from "@/components/HomeShell";
import { MaterialChooser } from "@/components/home/MaterialChooser";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Choose your materials — D&G Roof Network", robots: { index: false } };

/** The homeowner chooses the materials for their roof from what local suppliers sell. */
export default async function ChooseMaterials({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const req = db.serviceRequests.find((r) => r.token === token);
  if (!req || req.homeownerId === "deleted") notFound();
  const me = await findMe(db);
  const groups = groupsForJob(req.jobType);
  const now = clock();
  const rows = supplierRows(db, now); // once for all groups
  return (
    <HomeShell>
      <Link href={`/find/r/${token}`} className="inline-flex min-h-10 items-center text-sm font-semibold text-brand">← Back to your request</Link>
      <section className="hero rise mb-5 mt-1 px-5 py-6 sm:px-8">
        <div className="relative z-[1] max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/75">{jobTypeLabel(req.jobType)} · {req.town}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">Choose your materials</h1>
          <p className="mt-2 text-white/85">Everything here is sold by suppliers in Dumfries &amp; Galloway. See where each is made, what it costs and who has it in stock — or leave it to your roofer.</p>
        </div>
      </section>
      {!me || me.id !== req.homeownerId ? <p className="surface p-5 text-mute">Only the person who sent this request can choose its materials, from the device they sent it on.</p>
        : req.materialsOrderedAt ? <p className="surface p-5 text-mute">Your roofer has already approved and ordered your materials. Call them if you want to change anything.</p>
        : !groups.length ? <p className="surface p-5 text-mute">There&apos;s nothing to choose for this kind of job — your roofer will pick the right materials.</p>
        : <MaterialChooser token={token} initial={Object.fromEntries((req.materialChoices ?? []).map((c) => [c.group, c.sku]))}
            groups={groups.map((g) => ({ id: g.id, label: g.label, help: g.help, options: optionsFor(db, g, req.town, req.jobType, now, rows) }))} />}
    </HomeShell>
  );
}
