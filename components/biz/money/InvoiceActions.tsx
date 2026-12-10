"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { chaseInvoice, markInvoicePaid, markInvoiceUnpaid, resendInvoice } from "@/lib/biz/money-actions";
import { btnGhost, btnPrimary, field } from "@/components/ui";

const METHODS = ["Bank transfer", "Card (pay link)", "Cash", "Cheque"];

/** Mark paid (with method), resend, chase now, copy the customer link. */
export function InvoiceActions({ id, paid, link }: { id: string; paid: boolean; link: string }) {
  const [method, setMethod] = useState(METHODS[0]);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => ReturnType<typeof resendInvoice>, ok: string) => start(async () => {
    setErr(""); setNote("");
    const r = await fn();
    if (!r.ok) setErr(r.error);
    else { setNote(ok); router.refresh(); }
  });
  return (
    <div className="space-y-2 print:hidden">
      {!paid ? (
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor={`m-${id}`}>Paid by</label>
          <select id={`m-${id}`} className={field("w-full sm:w-48")} value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select>
          <button type="button" className={btnPrimary} disabled={pending} onClick={() => run(() => markInvoicePaid(id, method), "Marked as paid.")}>Mark paid</button>
        </div>
      ) : (
        <button type="button" className={btnGhost} disabled={pending} onClick={() => { if (window.confirm("Mark this invoice as unpaid again?")) run(() => markInvoiceUnpaid(id), "Marked as unpaid."); }}>Undo paid</button>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnGhost} disabled={pending} onClick={() => run(() => resendInvoice(id), "Invoice queued to the customer by text and email.")}>Resend</button>
        {!paid && <button type="button" className={btnGhost} disabled={pending} onClick={() => run(() => chaseInvoice(id), "Chase queued by text and email.")}>Chase now</button>}
        <button type="button" className={btnGhost} onClick={() => { const url = link.startsWith("http") ? link : `${window.location.origin}${link}`; navigator.clipboard?.writeText(url).then(() => setNote("Customer link copied."), () => setNote(url)); }}>Copy customer link</button>
        <button type="button" className={btnGhost} onClick={() => window.print()}>Print / PDF</button>
      </div>
      {pending && <p className="text-sm text-mute">Saving…</p>}
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
      {note && <p role="status" className="break-all text-sm text-good">{note}</p>}
    </div>
  );
}
