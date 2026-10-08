import Link from "next/link";
import type { Me } from "@/lib/auth";
import type { Job } from "@/lib/types";
import { canManage } from "@/lib/biz/common";
import { FLAG_TEXT, jobMaterials, jobProfit, LOW_MARGIN } from "@/lib/biz/profit";
import { markLeftoverDone, removeLeftover } from "@/lib/biz/profit-actions";
import { clock, gbp, units } from "@/lib/format";
import { Badge, Card, linkBtn } from "@/components/ui";
import { ActButton } from "@/components/ActButton";
import { LeftoverForm } from "./LeftoverForm";

const ACTION_LABEL = { return: "Return for credit", next_job: "Next job", store: "Van / yard" } as const;
const STATUS_TONE = { logged: "blue", requested: "amber", done: "green" } as const;

/** Quote vs costs, margin, labour days, and leftover materials. Owner/office only. */
export function JobProfit({ me, job }: { me: Me; job: Job }) {
  const { db, user, org } = me;
  if (!canManage(user.role) || job.status === "quoted") return null;
  const now = clock();
  const p = jobProfit(db, job, now);
  const scale = Math.max(p.quote, p.costs, 1);
  const pct = (n: number) => `${Math.max(0, Math.min(100, (n / scale) * 100))}%`;
  const red = p.marginPct < LOW_MARGIN;
  const items = jobMaterials(db, job);
  const left = db.leftovers.filter((l) => l.rooferId === org.id && l.jobId === job.id);
  const incoming = db.leftovers.filter((l) => l.rooferId === org.id && l.toJobId === job.id);
  const productName = (supplierId: string, sku: string) => db.products.find((x) => x.supplierId === supplierId && x.sku === sku)?.name ?? sku;
  const jobRef = (id?: string) => db.jobs.find((j) => j.id === id)?.ref ?? "";
  const nextJobs = db.jobs.filter((j) => j.rooferId === org.id && j.id !== job.id && ["quoted", "booked", "in_progress"].includes(j.status)).map((j) => ({ id: j.id, label: `${j.ref} · ${j.title}` }));

  return (
    <Card title="Job profit" action={<Link href="/r/profit" className={`${linkBtn} text-brand`}>All jobs</Link>}>
      <div className="space-y-4 text-sm">
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-mute">Margin</span>
            <span className={`text-2xl font-semibold tabular ${red ? "text-bad" : "text-good"}`}>{p.quote > 0 && p.costs > 0 ? `${Math.round(p.marginPct)}%` : "—"}</span>
          </div>
          <p className={`text-right text-sm tabular ${p.profit < 0 ? "text-bad" : ""}`}>{p.profit < 0 ? "Loss" : "Profit"} {gbp(Math.abs(p.profit))}{job.status !== "complete" ? " so far" : ""}</p>
        </div>

        <div className="space-y-1.5" aria-label="Quote compared with costs">
          <div className="flex items-center gap-2"><span className="w-12 shrink-0 text-xs text-mute">Quote</span><div className="h-3 min-w-0 flex-1 rounded bg-slate-100"><div className="h-3 rounded bg-brand" style={{ width: pct(p.quote) }} /></div></div>
          <div className="flex items-center gap-2"><span className="w-12 shrink-0 text-xs text-mute">Costs</span>
            <div className="flex h-3 min-w-0 flex-1 overflow-hidden rounded bg-slate-100">
              <div className="h-3 bg-sky-500" style={{ width: pct(p.materials) }} title="Materials" />
              <div className="h-3 bg-amber-500" style={{ width: pct(p.labour) }} title="Labour" />
              <div className="h-3 bg-violet-500" style={{ width: pct(p.hire) }} title="Hire" />
            </div>
          </div>
        </div>

        <dl className="space-y-1">
          <div className="flex justify-between gap-2"><dt>Quote (ex VAT)</dt><dd className="tabular">{gbp(p.quote)}</dd></div>
          <div className="flex justify-between gap-2"><dt><span className="mr-1.5 inline-block size-2.5 rounded-sm bg-sky-500" />Materials</dt><dd className="tabular">{gbp(p.materials)}</dd></div>
          <div className="flex justify-between gap-2"><dt><span className="mr-1.5 inline-block size-2.5 rounded-sm bg-amber-500" />Labour</dt><dd className="tabular">{gbp(p.labour)}</dd></div>
          {p.hire > 0 && <div className="flex justify-between gap-2"><dt><span className="mr-1.5 inline-block size-2.5 rounded-sm bg-violet-500" />Plant hire</dt><dd className="tabular">{gbp(p.hire)}</dd></div>}
          <div className="flex justify-between gap-2 border-t border-edge pt-1 font-semibold"><dt>Costs</dt><dd className="tabular">{gbp(p.costs)}</dd></div>
        </dl>

        <div>
          <div className="flex justify-between gap-2"><span>Labour days used</span><span className={`tabular ${p.flags.includes("labour_over") ? "font-semibold text-bad" : ""}`}>{p.labourDays.toFixed(1)} of {p.labourDaysQuoted}</span></div>
          {p.labourDaysQuoted > 0 && <div className="mt-1 h-2 rounded bg-slate-100"><div className={`h-2 rounded ${p.labourDays > p.labourDaysQuoted ? "bg-bad" : "bg-good"}`} style={{ width: `${Math.min(100, (p.labourDays / p.labourDaysQuoted) * 100)}%` }} /></div>}
          {!p.labourHours && job.legacyLabourCost ? <p className="mt-1 text-xs text-mute">Labour from before timesheets were kept.</p> : null}
        </div>

        {p.flags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {p.flags.map((f) => <Badge key={f} tone={f === "missing_clock_out" ? "amber" : "red"}>{FLAG_TEXT[f]}</Badge>)}
            {p.flags.includes("missing_clock_out") && <Link href="/r/timesheets" className={`${linkBtn} text-brand`}>Fix timesheets</Link>}
          </div>
        )}

        {items.length > 0 && (
          <div className="border-t border-edge pt-3">
            <h3 className="mb-1 font-semibold">Leftover materials</h3>
            <p className="mb-2 text-xs text-mute">Anything not used? Send it back for credit, take it to the next job, or keep it in the van.</p>
            <ul className="divide-y divide-edge">
              {items.map((m) => {
                const logged = left.filter((l) => l.supplierId === m.supplierId && l.sku === m.sku).reduce((s, l) => s + l.qty, 0);
                return (
                  <li key={`${m.supplierId}|${m.sku}`} className="py-2">
                    <div className="flex items-start justify-between gap-2"><span className="min-w-0 break-words">{m.name}</span><span className="shrink-0 text-xs text-mute tabular">{units(m.qty, m.unit)}</span></div>
                    {logged < m.qty && <LeftoverForm jobId={job.id} supplierId={m.supplierId} sku={m.sku} max={m.qty - logged} jobs={nextJobs} />}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {left.length > 0 && (
          <div>
            <h3 className="mb-1 font-semibold">Logged leftovers</h3>
            <ul className="divide-y divide-edge">
              {left.map((l) => (
                <li key={l.id} className="space-y-1 py-2">
                  <p className="break-words">{l.qty} × {productName(l.supplierId, l.sku)}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={STATUS_TONE[l.status]}>{ACTION_LABEL[l.action]}{l.action === "next_job" && l.toJobId ? ` · ${jobRef(l.toJobId)}` : ""} · {l.status === "requested" ? "asked supplier" : l.status}</Badge>
                    {l.status !== "done" && <ActButton action={markLeftoverDone.bind(null, l.id)} className={`${linkBtn} text-brand`}>{l.action === "return" ? "Credited" : "Done"}</ActButton>}
                    {l.status === "logged" && <ActButton action={removeLeftover.bind(null, l.id)} className={`${linkBtn} text-bad`} confirm="Remove this leftover entry?">Remove</ActButton>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {incoming.length > 0 && (
          <div>
            <h3 className="mb-1 font-semibold">Leftovers coming to this job</h3>
            <ul className="space-y-1">
              {incoming.map((l) => <li key={l.id} className="break-words">{l.qty} × {productName(l.supplierId, l.sku)} <span className="text-mute">from {jobRef(l.jobId)}</span>{l.status === "done" ? " ✓" : ""}</li>)}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}
