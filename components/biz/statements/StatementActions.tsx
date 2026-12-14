"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Result } from "@/lib/act";
import {
  addAdjustment, chaseStatement, deleteDraft, makeStatements, markStatementPaid, markStatementUnpaid, rejectPaidClaim,
  saveSageSettings, savePaymentSettings, sayStatementPaid, sendAllDrafts, sendStatement,
} from "@/lib/biz/statement-actions";
import { btnDanger, btnGhost, btnPrimary, field, input, label } from "@/components/ui";

const METHODS = ["Bank transfer", "Card", "Cheque", "Cash"];

function useRun() {
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<Result>, ok: string | ((r: Result) => string), then?: string) => start(async () => {
    setErr(""); setNote("");
    const r = await fn();
    if (!r.ok) { setErr(r.error); return; }
    setNote(typeof ok === "string" ? ok : ok(r));
    if (then) router.push(then); else router.refresh();
  });
  const status = (
    <>
      {pending && <p className="text-sm text-mute">Saving…</p>}
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
      {note && <p role="status" className="text-sm text-good">{note}</p>}
    </>
  );
  return { run, pending, status };
}

/** Supplier: send, delete, credits and charges (drafts); mark paid, chase, confirm "we've paid" (sent). */
export function StatementActions({ id, status, paid, claimed }: { id: string; status: "draft" | "sent"; paid: boolean; claimed: boolean }) {
  const { run, pending, status: msg } = useRun();
  const [method, setMethod] = useState(METHODS[0]);
  const [desc, setDesc] = useState("");
  const [amount, setAmount] = useState("");
  const [credit, setCredit] = useState(true);
  if (status === "draft") {
    return (
      <div className="space-y-4 print:hidden">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} disabled={pending} onClick={() => run(() => sendStatement(id), "Sent. They've been told in the app and by text.")}>Send statement</button>
          <button type="button" className={btnDanger} disabled={pending} onClick={() => { if (window.confirm("Delete this draft? Its orders go on the next statement you make.")) run(() => deleteDraft(id), "Draft deleted.", "/s/statements?f=draft"); }}>Delete draft</button>
        </div>
        <form className="space-y-2 border-t border-edge pt-3" onSubmit={(e) => { e.preventDefault(); const n = Number(amount); run(() => addAdjustment({ id, desc, amount: credit ? -Math.abs(n) : Math.abs(n) }), "Line added."); setDesc(""); setAmount(""); }}>
          <div className="text-sm font-semibold">Add a credit or charge</div>
          <div className="flex gap-1" role="radiogroup" aria-label="Kind of line">
            {[["Credit", true], ["Charge", false]].map(([l, v]) => (
              <button key={String(l)} type="button" role="radio" aria-checked={credit === v} onClick={() => setCredit(v as boolean)} className={`inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-medium ${credit === v ? "bg-brand text-white" : "border border-edge bg-white"}`}>{l as string}</button>
            ))}
          </div>
          <label className={label} htmlFor={`d-${id}`}>What for</label>
          <input id={`d-${id}`} className={input} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={credit ? "e.g. 40 slates returned unused" : "e.g. Pallet charge"} maxLength={120} />
          <label className={label} htmlFor={`a-${id}`}>Amount, £ ex VAT</label>
          <input id={`a-${id}`} className={field("w-40")} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0.00" />
          <div><button type="submit" className={btnGhost} disabled={pending || !desc.trim() || !Number(amount)}>Add line</button></div>
        </form>
        {msg}
      </div>
    );
  }
  return (
    <div className="space-y-2 print:hidden">
      {claimed && !paid && (
        <div className="space-y-2 rounded-lg bg-violet-50 p-3 text-sm">
          <p>They say they&apos;ve paid. Check the bank, then:</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={pending} onClick={() => run(() => markStatementPaid(id, "Bank transfer"), "Marked as paid. They've been told.")}>It&apos;s in: mark paid</button>
            <button type="button" className={btnGhost} disabled={pending} onClick={() => run(() => rejectPaidClaim(id), "They've been told it hasn't arrived.")}>Not in the bank</button>
          </div>
        </div>
      )}
      {!paid ? (
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor={`m-${id}`}>Paid by</label>
          <select id={`m-${id}`} className={field("w-full sm:w-44")} value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select>
          <button type="button" className={claimed ? btnGhost : btnPrimary} disabled={pending} onClick={() => run(() => markStatementPaid(id, method), "Marked as paid. They've been told.")}>Mark paid</button>
        </div>
      ) : (
        <button type="button" className={btnGhost} disabled={pending} onClick={() => { if (window.confirm("Mark this statement as unpaid again?")) run(() => markStatementUnpaid(id), "Marked as unpaid."); }}>Undo paid</button>
      )}
      <div className="flex flex-wrap gap-2">
        {!paid && <button type="button" className={btnGhost} disabled={pending} onClick={() => run(() => chaseStatement(id), "Reminder sent in the app and by text.")}>Chase now</button>}
        <button type="button" className={btnGhost} onClick={() => window.print()}>Print / PDF</button>
      </div>
      {msg}
    </div>
  );
}

/** Supplier: "Make statements for <month>" and "Send all drafts". */
export function MakeStatements({ months, drafts }: { months: { value: string; label: string }[]; drafts: number }) {
  const { run, pending, status } = useRun();
  const [m, setM] = useState(months[0]?.value ?? "");
  return (
    <div className="space-y-2 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="st-month">Month</label>
        <select id="st-month" className={field("w-full sm:w-48")} value={m} onChange={(e) => setM(e.target.value)}>{months.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select>
        <button type="button" className={btnGhost} disabled={pending} onClick={() => run(() => makeStatements(m), (r) => `${"id" in r && r.id ? r.id : "New"} draft${"id" in r && r.id === "1" ? "" : "s"} made. Check them, then send.`, "/s/statements?f=draft")}>Make statements</button>
        {drafts > 0 && <button type="button" className={btnPrimary} disabled={pending} onClick={() => { if (window.confirm(`Send all ${drafts} draft statement${drafts === 1 ? "" : "s"} now? Each roofing company is told in the app and by text.`)) run(() => sendAllDrafts(), (r) => `${"id" in r && r.id ? r.id : "All"} sent.`, "/s/statements?f=unpaid"); }}>Send all {drafts} draft{drafts === 1 ? "" : "s"}</button>}
      </div>
      {status}
    </div>
  );
}

/** Bank details (both kinds of company) and, for suppliers, the days roofers get to pay. */
export function PaymentSettings({ bank, terms }: { bank?: { name: string; sortCode: string; account: string }; terms?: number }) {
  const { run, pending, status } = useRun();
  const [v, setV] = useState({ bankName: bank?.name ?? "", sortCode: bank?.sortCode ?? "", account: bank?.account ?? "", terms: terms === undefined ? "" : String(terms) });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); run(() => savePaymentSettings({ bankName: v.bankName, sortCode: v.sortCode, account: v.account, ...(terms !== undefined ? { terms: Number(v.terms) || 0 } : {}) }), "Saved."); }}>
      <label className={label} htmlFor="ps-name">Account name</label>
      <input id="ps-name" className={input} value={v.bankName} onChange={set("bankName")} autoComplete="off" />
      <div className="grid grid-cols-2 gap-2">
        <div><label className={label} htmlFor="ps-sort">Sort code</label><input id="ps-sort" className={input} inputMode="numeric" value={v.sortCode} onChange={set("sortCode")} placeholder="12-34-56" autoComplete="off" /></div>
        <div><label className={label} htmlFor="ps-acc">Account number</label><input id="ps-acc" className={input} inputMode="numeric" value={v.account} onChange={set("account")} placeholder="8 digits" autoComplete="off" /></div>
      </div>
      {terms !== undefined && (
        <>
          <label className={label} htmlFor="ps-terms">Days to pay a statement</label>
          <input id="ps-terms" className={field("w-28")} inputMode="numeric" value={v.terms} onChange={set("terms")} />
        </>
      )}
      <button type="submit" className={btnGhost} disabled={pending}>Save</button>
      {status}
    </form>
  );
}

/** Roofing company owner: "We've paid" (the supplier then confirms once it's in the bank). */
export function SayPaid({ id }: { id: string }) {
  const { run, pending, status } = useRun();
  const [method, setMethod] = useState(METHODS[0]);
  return (
    <div className="space-y-2 print:hidden">
      <p className="text-sm text-mute">Paid it? Tell them, so it&apos;s matched and the reminders stop.</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`sp-${id}`}>Paid by</label>
        <select id={`sp-${id}`} className={field("w-full sm:w-44")} value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select>
        <button type="button" className={btnPrimary} disabled={pending} onClick={() => run(() => sayStatementPaid(id, method), "Sent. They'll confirm once it's in the bank.")}>We&apos;ve paid</button>
      </div>
      <button type="button" className={btnGhost} onClick={() => window.print()}>Print / PDF</button>
      {status}
    </div>
  );
}

/** Supplier manager: the codes Sage uses — nominal codes, and each roofing company's account reference. */
export function SageCodes({ sales, bank, rows }: { sales: string; bank: string; rows: { id: string; name: string; ref: string; saved: boolean }[] }) {
  const { run, pending, status } = useRun();
  const [codes, setCodes] = useState({ sales, bank });
  const [refs, setRefs] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.id, r.ref])));
  const unsaved = rows.filter((r) => !r.saved).length;
  const clean = (s: string) => s.toUpperCase().replace(/\s+/g, "").slice(0, 8);
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => saveSageSettings({ ...codes, refs }), "Saved. Every download uses these codes from now on."); }}>
      <div className="grid grid-cols-2 gap-2">
        <div><label className={label} htmlFor="sg-sales">Sales nominal code</label><input id="sg-sales" className={input} inputMode="numeric" value={codes.sales} onChange={(e) => setCodes({ ...codes, sales: e.target.value.replace(/\D/g, "").slice(0, 8) })} /></div>
        <div><label className={label} htmlFor="sg-bank">Bank nominal code</label><input id="sg-bank" className={input} inputMode="numeric" value={codes.bank} onChange={(e) => setCodes({ ...codes, bank: e.target.value.replace(/\D/g, "").slice(0, 8) })} /></div>
      </div>
      <p className="text-xs text-mute">Sage&apos;s usual codes are 4000 for sales and 1200 for the bank. Use your own if your accountant set different ones up.</p>
      {rows.length > 0 && (
        <fieldset className="min-w-0 space-y-2 border-t border-edge pt-3">
          <legend className="text-sm font-semibold">Account reference in Sage</legend>
          <p className="text-xs text-mute">If a company already has an account in your Sage, type its reference here so its statements land on that account.{unsaved ? (unsaved === rows.length ? " These are our suggestions until you save." : ` ${unsaved} ${unsaved === 1 ? "is" : "are"} still our suggestion until you save.`) : ""}</p>
          <ul className="divide-y divide-edge">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-1.5">
                <label htmlFor={`sg-${r.id}`} className="min-w-0 flex-1 truncate text-sm">{r.name}{!r.saved && <span className="ml-1.5 text-xs text-mute">(suggested)</span>}</label>
                <input id={`sg-${r.id}`} className={field("w-32 shrink-0 font-mono uppercase")} value={refs[r.id] ?? ""} onChange={(e) => setRefs({ ...refs, [r.id]: clean(e.target.value) })} autoComplete="off" spellCheck={false} />
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <button type="submit" className={btnPrimary} disabled={pending}>Save codes</button>
      {status}
    </form>
  );
}
