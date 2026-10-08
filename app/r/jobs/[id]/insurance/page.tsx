import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { companyName, customerOf, workerName } from "@/lib/biz/common";
import { hireDays, jobMaterials, labourByWorker } from "@/lib/biz/profit";
import { clock, dateOnly, gbp, units, ymd } from "@/lib/format";
import { PrintButton } from "@/components/biz/photos/PrintButton";
import { photoUrl } from "@/components/biz/photos/photoUrl";

const VAT = 0.2;

export default async function InsuranceReport({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, org } = await requireMe("roofer", ["owner", "office"]);
  const job = db.jobs.find((j) => j.id === id && j.rooferId === org.id);
  if (!job) notFound();
  const now = clock();
  const cust = customerOf(db, job);
  const ins = job.insurance;
  const damage = job.photos.filter((p) => p.stage === "damage");
  const shown = damage.length ? damage : job.photos.filter((p) => p.stage === "before");
  const materials = jobMaterials(db, job);
  const labour = labourByWorker(db, job, now).filter((w) => w.hours > 0);
  const hires = db.hires.filter((h) => h.jobId === job.id && h.rooferId === org.id);
  const rows: { desc: string; qty: string; amount: number }[] = [
    ...materials.map((m) => ({ desc: m.name, qty: units(m.qty, m.unit), amount: m.qty * m.price })),
    ...labour.map((w) => ({ desc: `Labour — ${workerName(db, w.workerId)}`, qty: `${(w.hours / 8).toFixed(1)} days`, amount: w.cost })),
    ...(!labour.length && job.legacyLabourCost ? [{ desc: "Labour", qty: "", amount: job.legacyLabourCost }] : []),
    ...hires.map((h) => { const d = hireDays(h.onHire, h.offHire, now); return { desc: `${h.item} hire (${h.company})`, qty: `${d} day${d === 1 ? "" : "s"}`, amount: d * h.dailyRate }; }),
  ];
  const net = rows.reduce((s, r) => s + r.amount, 0);
  const cell = "px-2 py-1.5";

  return (
    <div className="space-y-5">
      <style>{`@media print { body > div > header, body > div > div.border-b { display: none !important; } main { max-width: none !important; padding: 0 !important; } @page { margin: 14mm; } }`}</style>
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/r/jobs/${job.id}`} className="inline-flex min-h-10 items-center text-sm text-brand">← {job.ref}</Link>
        <PrintButton />
      </div>

      <section className="min-w-0 space-y-1">
        <p className="text-sm text-mute">{companyName(org)} · {org.town} · {org.phone}</p>
        <h1 className="text-2xl font-bold">Insurance report · {job.ref}</h1>
        <p className="text-sm text-mute">Prepared {dateOnly(ymd(now))}</p>
      </section>

      {!ins && <p className="rounded-lg bg-warn-tint p-3 text-sm text-warn print:hidden">No insurer or claim reference recorded on this job yet.</p>}

      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 rounded-xl border border-edge bg-card p-4 text-sm sm:grid-cols-2">
        <div className="grid grid-cols-[7rem_1fr] gap-2"><dt className="text-mute">Insurer</dt><dd className="min-w-0">{ins?.insurer || "—"}</dd></div>
        <div className="grid grid-cols-[7rem_1fr] gap-2"><dt className="text-mute">Claim ref</dt><dd className="min-w-0 break-words">{ins?.claimRef || "—"}</dd></div>
        <div className="grid grid-cols-[7rem_1fr] gap-2"><dt className="text-mute">Policyholder</dt><dd className="min-w-0">{cust?.name ?? "—"}</dd></div>
        <div className="grid grid-cols-[7rem_1fr] gap-2"><dt className="text-mute">Property</dt><dd className="min-w-0">{job.address}</dd></div>
        <div className="grid grid-cols-[7rem_1fr] gap-2"><dt className="text-mute">Work dates</dt><dd>{job.startDate ? dateOnly(job.startDate) : "—"}{job.completedAt ? ` – ${dateOnly(ymd(Date.parse(job.completedAt)))}` : ""}</dd></div>
        <div className="grid grid-cols-[7rem_1fr] gap-2"><dt className="text-mute">Work</dt><dd className="min-w-0">{job.title}</dd></div>
        <div className="grid grid-cols-1 gap-1 sm:col-span-2"><dt className="text-mute">Damage</dt><dd className="whitespace-pre-line">{ins?.damage || job.notes || "—"}</dd></div>
      </dl>

      <section>
        <h2 className="mb-2 text-lg font-semibold">{damage.length ? "Damage photos" : "Before photos"} ({shown.length})</h2>
        {shown.length ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {shown.map((p) => (
              <figure key={p.key} className="min-w-0 break-inside-avoid">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoUrl(job.id, p.key)} alt={p.caption || "Damage photo"} className="aspect-[4/3] w-full rounded-lg bg-slate-100 object-cover ring-1 ring-edge" />
                <figcaption className="mt-1 text-xs text-mute">{dateOnly(ymd(Date.parse(p.at)))}{p.caption ? ` · ${p.caption}` : ""}</figcaption>
              </figure>
            ))}
          </div>
        ) : <p className="text-sm text-mute">No damage photos yet — add them on the job page (stage: Damage).</p>}
      </section>

      <section className="break-inside-avoid">
        <h2 className="mb-2 text-lg font-semibold">Itemised costs</h2>
        <div className="-mx-4 overflow-x-auto px-4">
          <table className="w-full min-w-[300px] text-sm">
            <thead><tr className="border-b border-edge text-left text-xs uppercase tracking-wide text-mute"><th className={cell}>Item</th><th className={`${cell} text-right`}>Qty</th><th className={`${cell} text-right`}>£ ex VAT</th></tr></thead>
            <tbody className="divide-y divide-edge">
              {rows.length ? rows.map((r, i) => <tr key={i}><td className={cell}>{r.desc}</td><td className={`${cell} whitespace-nowrap text-right tabular`}>{r.qty}</td><td className={`${cell} text-right tabular`}>{gbp(r.amount)}</td></tr>) : <tr><td className={cell} colSpan={3}>No materials, labour or hire recorded yet.</td></tr>}
            </tbody>
            <tfoot className="border-t-2 border-edge">
              <tr><td className={cell} colSpan={2}>Subtotal</td><td className={`${cell} text-right tabular`}>{gbp(net)}</td></tr>
              <tr><td className={cell} colSpan={2}>VAT at 20%</td><td className={`${cell} text-right tabular`}>{gbp(net * VAT)}</td></tr>
              <tr className="font-semibold"><td className={cell} colSpan={2}>Total inc VAT</td><td className={`${cell} text-right tabular`}>{gbp(net * (1 + VAT))}</td></tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-3 text-sm">Agreed price for the works: <b>{gbp(job.quoteValue)}</b> ex VAT · <b>{gbp(job.quoteValue * (1 + VAT))}</b> inc VAT.</p>
      </section>
    </div>
  );
}
