import Link from "next/link";
import type { Me } from "@/lib/auth";
import type { Job } from "@/lib/types";
import { canManage } from "@/lib/biz/common";
import { finalAmount, invoicedForJob, invoicesForJob, invoiceState, invoiceTotal, KIND_LABEL } from "@/lib/biz/money";
import { clock, gbp } from "@/lib/format";
import { Badge, Card } from "@/components/ui";
import { RaiseInvoice } from "./RaiseInvoice";

/** Invoices for this job on the job page: invoiced vs quote, raise deposit / stage / final. Owner and office only. */
export function JobMoney({ me, job }: { me: Me; job: Job }) {
  if (me.org.kind !== "roofer" || !canManage(me.user.role) || job.rooferId !== me.org.id) return null;
  const now = clock();
  const invs = invoicesForJob(me.db, job).sort((a, b) => a.issuedAt.localeCompare(b.issuedAt));
  const invoiced = invoicedForJob(me.db, job);
  const left = finalAmount(me.db, job);
  const pct = job.quoteValue > 0 ? Math.min(100, Math.round((invoiced / job.quoteValue) * 100)) : 0;
  return (
    <Card title="Invoices" action={<Link href="/r/money" className="text-sm text-brand">Money →</Link>}>
      <div className="mb-3 text-sm">
        <div className="flex justify-between gap-2"><span className="text-mute">Invoiced</span><span className="tabular"><b>{gbp(invoiced)}</b> of {gbp(job.quoteValue)}</span></div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden><div className="h-full bg-brand" style={{ width: `${pct}%` }} /></div>
        <div className="mt-1 text-xs text-mute">Ex VAT · {gbp(left)} still to invoice</div>
      </div>
      {invs.length > 0 && (
        <ul className="-mx-4 mb-3 divide-y divide-edge border-y border-edge">
          {invs.map((i) => {
            const s = invoiceState(i, now);
            return (
              <li key={i.id}>
                <Link href={`/r/money/invoices/${i.id}`} className="flex min-h-11 items-center justify-between gap-2 px-4 py-2 text-sm hover:bg-slate-50">
                  <span className="min-w-0"><b>{i.number}</b> <span className="text-mute">{KIND_LABEL[i.kind]}</span></span>
                  <span className="flex shrink-0 items-center gap-2"><span className="tabular">{gbp(invoiceTotal(i))}</span><Badge tone={s.tone}>{s.label}</Badge></span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {job.status !== "cancelled" && job.quoteValue > 0 && <RaiseInvoice jobId={job.id} quote={job.quoteValue} left={left} hasDeposit={invs.some((i) => i.kind === "deposit")} />}
    </Card>
  );
}
