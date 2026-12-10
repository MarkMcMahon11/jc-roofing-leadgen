import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/store";
import { companyName, customerOf, JOB_TYPE_LABEL } from "@/lib/biz/common";
import { jobMaterials } from "@/lib/biz/profit";
import { dateOnly, units, ymd } from "@/lib/format";
import { PrintButton } from "@/components/biz/photos/PrintButton";
import { photoUrl, STAGE_LABEL } from "@/components/biz/photos/photoUrl";
import type { JobPhoto } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your roof job report", robots: { index: false, follow: false }, referrer: "no-referrer" };

const day = (iso?: string) => (iso ? dateOnly(iso.length > 10 ? ymd(Date.parse(iso)) : iso) : "—");

function Photo({ jobId, p, token }: { jobId: string; p: JobPhoto; token: string }) {
  return (
    <figure className="min-w-0 break-inside-avoid">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photoUrl(jobId, p.key, token)} alt={p.caption || `${STAGE_LABEL[p.stage]} photo`} loading="lazy" className="aspect-[4/3] w-full rounded-lg bg-slate-100 object-cover ring-1 ring-slate-200" />
      <figcaption className="mt-1 text-xs text-slate-600">{STAGE_LABEL[p.stage]}{p.caption ? ` · ${p.caption}` : ""}</figcaption>
    </figure>
  );
}

export default async function CustomerReport({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(token)) notFound();
  const db = await getDb();
  const job = db.jobs.find((j) => j.reportToken === token);
  if (!job) notFound();
  const org = db.orgs.find((o) => o.id === job.rooferId);
  if (!org) notFound();
  const cust = customerOf(db, job);
  const before = job.photos.filter((p) => p.stage === "before");
  const after = job.photos.filter((p) => p.stage === "after");
  const others = job.photos.filter((p) => p.stage === "during" || p.stage === "damage");
  const pairs = Math.max(before.length, after.length);
  const materials = jobMaterials(db, job);
  const name = companyName(org);
  const g = job.guarantee;
  const expires = g ? ymd(new Date(Date.parse(g.issuedAt)).setUTCFullYear(new Date(g.issuedAt).getUTCFullYear() + g.years)) : "";

  return (
    <div className="min-h-dvh bg-slate-50 print:bg-white">
      <style>{`@media print { @page { margin: 14mm; } .report-card { box-shadow: none !important; border: 0 !important; } }`}</style>
      <header className="text-white print:text-black" style={{ background: org.color }}>
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-4 print:px-0">
          <div className="min-w-0">
            <p className="text-xl font-bold">{name}</p>
            <p className="text-sm opacity-90">{org.town}{org.phone ? ` · ${org.phone}` : ""}</p>
          </div>
          <PrintButton />
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-5 text-slate-900 print:px-0">
        <section className="report-card rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h1 className="text-2xl font-bold">Job report · {job.title}</h1>
          <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div className="grid grid-cols-[7rem_1fr] gap-2"><dt className="text-slate-600">Customer</dt><dd className="min-w-0">{cust?.name ?? "—"}</dd></div>
            <div className="grid grid-cols-[7rem_1fr] gap-2"><dt className="text-slate-600">Reference</dt><dd>{job.ref}</dd></div>
            <div className="grid grid-cols-[7rem_1fr] gap-2"><dt className="text-slate-600">Address</dt><dd className="min-w-0">{job.address}{job.town && !job.address.includes(job.town) ? `, ${job.town}` : ""}</dd></div>
            <div className="grid grid-cols-[7rem_1fr] gap-2"><dt className="text-slate-600">Work</dt><dd>{JOB_TYPE_LABEL[job.type]}</dd></div>
            <div className="grid grid-cols-[7rem_1fr] gap-2"><dt className="text-slate-600">Started</dt><dd>{day(job.startDate)}</dd></div>
            <div className="grid grid-cols-[7rem_1fr] gap-2"><dt className="text-slate-600">Finished</dt><dd>{job.status === "complete" ? day(job.completedAt) : "In progress"}</dd></div>
          </dl>
        </section>

        {pairs > 0 && (
          <section className="report-card rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-lg font-semibold">Before and after</h2>
            <div className="space-y-4">
              {Array.from({ length: pairs }, (_, i) => (
                <div key={i} className="grid grid-cols-2 gap-2 sm:gap-3">
                  {before[i] ? <Photo jobId={job.id} p={before[i]} token={token} /> : <div />}
                  {after[i] ? <Photo jobId={job.id} p={after[i]} token={token} /> : <div />}
                </div>
              ))}
            </div>
          </section>
        )}

        {others.length > 0 && (
          <section className="report-card rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-lg font-semibold">During the work</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">{others.map((p) => <Photo key={p.key} jobId={job.id} p={p} token={token} />)}</div>
          </section>
        )}

        {materials.length > 0 && (
          <section className="report-card rounded-xl border border-slate-200 bg-white p-4 shadow-sm break-inside-avoid">
            <h2 className="mb-2 text-lg font-semibold">Materials used</h2>
            <ul className="divide-y divide-slate-100 text-sm">
              {materials.map((m) => (
                <li key={`${m.supplierId}|${m.sku}`} className="flex justify-between gap-3 py-1.5"><span className="min-w-0">{m.name}</span><span className="shrink-0 tabular-nums text-slate-600">{units(m.qty, m.unit)}</span></li>
              ))}
            </ul>
          </section>
        )}

        <section className="report-card break-inside-avoid rounded-xl border-2 border-slate-300 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Guarantee certificate</h2>
          {g ? (
            <div className="mt-2 space-y-2 text-sm">
              <p className="text-base"><b>{name}</b> guarantees the workmanship on this job at <b>{job.address}</b> for <b>{g.years} year{g.years === 1 ? "" : "s"}</b>.</p>
              <dl className="grid grid-cols-1 gap-y-1 sm:grid-cols-2">
                <div className="grid grid-cols-[7rem_1fr] gap-2"><dt className="text-slate-600">Issued</dt><dd>{day(g.issuedAt)}</dd></div>
                <div className="grid grid-cols-[7rem_1fr] gap-2"><dt className="text-slate-600">Valid until</dt><dd>{day(expires)}</dd></div>
                <div className="grid grid-cols-[7rem_1fr] gap-2 sm:col-span-2"><dt className="text-slate-600">Manufacturer</dt><dd>{g.manufacturerRegistered ? "Registered with the materials manufacturer" : "Manufacturer registration pending"}</dd></div>
              </dl>
              <p className="text-xs text-slate-600">Keep this page for your records. Job reference {job.ref}.</p>
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-600">Your guarantee will appear here once the job is finished and signed off.</p>
          )}
        </section>

        <p className="pb-6 text-center text-xs text-slate-500">Questions about the work? Call {name}{org.phone ? ` on ${org.phone}` : ""}.</p>
      </main>
    </div>
  );
}
