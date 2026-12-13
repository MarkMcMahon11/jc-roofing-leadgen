import type { Db, Invoice } from "@/lib/types";
import { companyName } from "@/lib/biz/common";
import { invoiceNet, invoiceState, invoiceTotal, invoiceVat, reverseChargeVat, REVERSE_CHARGE_WORDING, KIND_LABEL } from "@/lib/biz/money";
import { dateOnly, gbp, ymd } from "@/lib/format";
import { Badge } from "@/components/ui";

/** The printable invoice itself — used by the office page and the customer's public page. */
export function InvoiceDoc({ db, inv, now, payLink }: { db: Db; inv: Invoice; now: number; payLink: string }) {
  const org = db.orgs.find((o) => o.id === inv.rooferId);
  const cust = db.customers.find((c) => c.id === inv.customerId);
  const job = db.jobs.find((j) => j.id === inv.jobId);
  const s = invoiceState(inv, now);
  return (
    <article className="min-w-0 rounded-xl border border-edge bg-white p-4 shadow-sm sm:p-8 print:border-0 print:p-0 print:shadow-none">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-edge pb-4">
        <div className="min-w-0">
          <div className="text-xl font-bold" style={{ color: org?.color }}>{org ? companyName(org) : "Roofing company"}</div>
          <div className="text-sm text-mute">{org?.town}{org?.phone ? ` · ${org.phone}` : ""}</div>
        </div>
        <div className="text-left sm:text-right">
          <div className="text-2xl font-bold">Invoice</div>
          <div className="text-sm"><b>{inv.number}</b> · {KIND_LABEL[inv.kind]}</div>
          <div className="mt-1 print:hidden"><Badge tone={s.tone}>{s.label}</Badge></div>
        </div>
      </header>
      <section className="grid grid-cols-1 gap-4 py-4 text-sm sm:grid-cols-2">
        <div className="min-w-0">
          <div className="text-xs font-medium uppercase tracking-wide text-mute">Bill to</div>
          <div className="font-medium">{cust?.name ?? "Customer"}</div>
          <div className="break-words">{cust?.address}{cust?.town ? `, ${cust.town}` : ""}</div>
          {job && <div className="mt-1 text-mute">Job {job.ref} · {job.address}</div>}
        </div>
        <dl className="grid grid-cols-[7rem_1fr] gap-x-2 gap-y-1 sm:justify-self-end">
          <dt className="text-mute">Invoice date</dt><dd>{dateOnly(ymd(Date.parse(inv.issuedAt)))}</dd>
          <dt className="text-mute">Due date</dt><dd className={s.kind === "overdue" ? "font-semibold text-bad" : ""}>{dateOnly(inv.dueAt)}</dd>
          {inv.paidAt && <><dt className="text-mute">Paid</dt><dd>{dateOnly(ymd(Date.parse(inv.paidAt)))}{inv.paidVia ? ` · ${inv.paidVia}` : ""}</dd></>}
        </dl>
      </section>
      <table className="w-full text-sm">
        <thead><tr className="border-b border-edge text-left text-xs uppercase tracking-wide text-mute"><th className="py-2 font-medium">Description</th><th className="py-2 text-right font-medium">Amount</th></tr></thead>
        <tbody className="divide-y divide-edge">
          {inv.lines.map((l, k) => <tr key={k}><td className="break-words py-2 pr-3">{l.desc}</td><td className="py-2 text-right tabular">{gbp(l.amount)}</td></tr>)}
        </tbody>
      </table>
      <dl className="ml-auto mt-3 grid max-w-xs grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-edge pt-3 text-sm">
        <dt className="text-mute">Subtotal (ex VAT)</dt><dd className="text-right tabular">{gbp(invoiceNet(inv))}</dd>
        <dt className="text-mute">{inv.vat === "standard" ? "VAT at 20%" : inv.vat === "reverse_charge" ? "VAT (reverse charge)" : "VAT"}</dt><dd className="text-right tabular">{gbp(invoiceVat(inv))}</dd>
        <dt className="font-semibold">Total due</dt><dd className="text-right text-lg font-bold tabular">{gbp(invoiceTotal(inv))}</dd>
      </dl>
      {inv.vat === "reverse_charge" && (
        <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm"><b>Reverse charge:</b> {REVERSE_CHARGE_WORDING}. VAT at 20% of {gbp(reverseChargeVat(inv))} is to be accounted for by the customer (VAT Act 1994, section 55A).</p>
      )}
      {inv.vat === "none" && <p className="mt-3 text-sm text-mute">No VAT charged.</p>}
      {!inv.paidAt && (
        <section className="mt-5 grid grid-cols-1 gap-3 border-t border-edge pt-4 text-sm sm:grid-cols-2">
          <div>
            <div className="font-semibold">Pay by bank transfer</div>
            {org?.bank ? (
              <div className="text-mute">Account name: {org.bank.name}<br />Sort code: {org.bank.sortCode} · Account: {org.bank.account}<br />Reference: {inv.number}</div>
            ) : (
              <div className="text-mute">Reference: {inv.number}. Ask {org ? companyName(org) : "us"}{org?.phone ? ` on ${org.phone}` : ""} for our bank details.</div>
            )}
          </div>
          <div>
            <div className="font-semibold">Pay by card</div>
            <a href={payLink} className="break-all text-brand underline">Pay {gbp(invoiceTotal(inv))} by card</a>
            <div className="text-xs text-mute">Card payments switch on when Stripe is connected.</div>
          </div>
        </section>
      )}
    </article>
  );
}
