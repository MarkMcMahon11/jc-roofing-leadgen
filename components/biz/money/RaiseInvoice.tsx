"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { raiseInvoice } from "@/lib/biz/money-actions";
import { btnGhost, btnPrimary, input, label } from "@/components/ui";

type Kind = "deposit" | "stage" | "final";
type Vat = "standard" | "reverse_charge" | "none";
const r2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Raise a deposit / stage / final invoice for a job. `left` = quote minus everything invoiced so far (ex VAT). */
export function RaiseInvoice({ jobId, quote, left, hasDeposit }: { jobId: string; quote: number; left: number; hasDeposit: boolean }) {
  const [open, setOpen] = useState<Kind | null>(null);
  const [pct, setPct] = useState("30");
  const [vat, setVat] = useState<Vat>("standard");
  const [desc, setDesc] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const p = Number(pct);
  const net = open === "final" ? left : Math.min(left, r2((quote * (p > 0 ? p : 0)) / 100));
  const gross = vat === "standard" ? r2(net * 1.2) : net;
  const pick = (k: Kind) => { setErr(""); setOpen(k); setPct(k === "deposit" ? "30" : "25"); };

  if (left <= 0) return <p className="text-sm text-good">The quote is fully invoiced.</p>;
  if (!open)
    return (
      <div className="flex flex-wrap gap-2">
        {!hasDeposit && <button type="button" className={btnPrimary} onClick={() => pick("deposit")}>Raise deposit</button>}
        <button type="button" className={btnGhost} onClick={() => pick("stage")}>Stage payment</button>
        <button type="button" className={hasDeposit ? btnPrimary : btnGhost} onClick={() => pick("final")}>Raise final</button>
      </div>
    );
  return (
    <div className="space-y-3 rounded-lg border border-edge p-3">
      <div className="text-sm font-semibold">{open === "deposit" ? "Deposit invoice" : open === "stage" ? "Stage payment invoice" : "Final invoice"}</div>
      {open !== "final" && (
        <div><label className={label} htmlFor={`pct-${jobId}`}>Percentage of the quote</label><input id={`pct-${jobId}`} className={input} inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} /></div>
      )}
      <div>
        <label className={label} htmlFor={`vat-${jobId}`}>VAT</label>
        <select id={`vat-${jobId}`} className={input} value={vat} onChange={(e) => setVat(e.target.value as Vat)}>
          <option value="standard">Standard 20% (homeowners, most customers)</option>
          <option value="reverse_charge">Domestic reverse charge (VAT-registered contractor)</option>
          <option value="none">No VAT (we&apos;re not VAT registered)</option>
        </select>
        {vat === "reverse_charge" && <p className="mt-1 text-xs text-mute">Only for construction work for a VAT- and CIS-registered contractor who isn&apos;t the end user. The invoice shows no VAT and says the customer accounts for it to HMRC.</p>}
      </div>
      <div><label className={label} htmlFor={`desc-${jobId}`}>Description (optional)</label><input id={`desc-${jobId}`} className={input} value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={160} /></div>
      <p className="text-sm">Invoice: <b className="tabular">{money(net)}</b> ex VAT · <b className="tabular">{money(gross)}</b> to pay</p>
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnPrimary} disabled={pending || !(net > 0)} onClick={() => start(async () => {
          setErr("");
          const r = await raiseInvoice({ jobId, kind: open, pct: open === "final" ? undefined : p, vat, desc: desc || undefined });
          if (!r.ok) setErr(r.error);
          else router.push(`/r/money/invoices/${r.id}`);
        })}>{pending ? "Saving…" : "Create invoice"}</button>
        <button type="button" className={btnGhost} onClick={() => setOpen(null)}>Cancel</button>
      </div>
    </div>
  );
}
