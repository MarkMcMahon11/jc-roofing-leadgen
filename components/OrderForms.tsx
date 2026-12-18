"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Result } from "@/lib/actions";
import { addMessage, collectSigned, confirmReceipt, deliverSigned, moveOrder, pickLine, proposeSub, resolveIssue } from "@/lib/actions";
import { SignoffButton } from "./SignoffSheet";
import { btnDanger, btnGhost, btnPrimary, field, input, linkBtn } from "./ui";

function useAct() {
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const router = useRouter();
  const run = (fn: () => Promise<Result>, after?: () => void) => {
    setErr("");
    start(async () => {
      const r = await fn();
      if (!r.ok) setErr(r.error);
      else {
        after?.();
        router.refresh();
      }
    });
  };
  return { pending, err, run };
}
const Err = ({ e }: { e: string }) => (e ? <p role="alert" className="mt-1 text-sm text-bad">{e}</p> : null);

export function PickLine({ id, idx, qty, picked, reason }: { id: string; idx: number; qty: number; picked?: number; reason?: string }) {
  const [n, setN] = useState(String(picked ?? qty));
  const [why, setWhy] = useState(reason ?? "");
  const { pending, err, run } = useAct();
  const short = Number(n) < qty;
  return (
    <div className="mt-2 rounded-lg bg-slate-50 p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm" htmlFor={`p${idx}`}>Picked</label>
        <input id={`p${idx}`} inputMode="numeric" className={field("w-24")} value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ""))} />
        <button className={picked !== undefined ? btnGhost : btnPrimary} disabled={pending || n === ""} onClick={() => run(() => pickLine(id, idx, Number(n), why))}>
          {picked !== undefined ? "Update" : short ? "Save short pick" : `✓ All ${qty} picked`}
        </button>
      </div>
      {short && <input className={`${input} mt-2`} placeholder="Why short? e.g. only 260 in Bay A3, more due Fri" value={why} onChange={(e) => setWhy(e.target.value)} />}
      <Err e={err} />
    </div>
  );
}

export function SubForm({ id, idx, options }: { id: string; idx: number; options: { sku: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [sku, setSku] = useState(options[0]?.sku ?? "");
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const { pending, err, run } = useAct();
  if (!options.length) return null;
  if (!open) return <button className={`${linkBtn} text-brand`} onClick={() => setOpen(true)}>Offer a substitute…</button>;
  return (
    <div className="mt-2 space-y-2 rounded-lg border border-edge p-2.5">
      <select className={input} value={sku} onChange={(e) => setSku(e.target.value)}>{options.map((o) => <option key={o.sku} value={o.sku}>{o.name}</option>)}</select>
      <div className="flex gap-2">
        <input className={field("w-28")} inputMode="numeric" placeholder="Qty" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} />
        <input className={input} placeholder="Note to roofer" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="flex gap-2">
        <button className={btnPrimary} disabled={pending} onClick={() => run(() => proposeSub(id, idx, sku, Number(qty), note), () => setOpen(false))}>Send to roofer for approval</button>
        <button className={btnGhost} onClick={() => setOpen(false)}>Cancel</button>
      </div>
      <Err e={err} />
    </div>
  );
}

export function DispatchForm({ id }: { id: string }) {
  const [van, setVan] = useState("Van 1");
  const { pending, err, run } = useAct();
  return (
    <div className="space-y-2">
      <select className={input} value={van} onChange={(e) => setVan(e.target.value)}>{["Van 1", "Van 2", "Hiab lorry"].map((v) => <option key={v}>{v}</option>)}</select>
      <button className={btnPrimary} disabled={pending} onClick={() => run(() => moveOrder(id, "dispatched", { van }))}>Loaded — out for delivery</button>
      <Err e={err} />
    </div>
  );
}

type HandoverProps = { id: string; facts: [string, string][]; items: string[] };

/** Driver at the site: "Delivered" opens the sign-for-it form for whoever's receiving it. */
export function DeliverForm({ id, facts, items }: HandoverProps) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-mute">At the site? Tap Delivered and hand your phone to the person taking it — they sign for it.</p>
      <SignoffButton
        label={<>✍️ Delivered — get it signed</>}
        submit={(v) => deliverSigned(id, v)}
        config={{
          title: "Sign for delivery", intro: "Hand the phone to the person receiving it.", facts, items,
          nameLabel: "Who's receiving it?", rolePlaceholder: "e.g. Site foreman, Cairn Campbell",
          unsigned: { label: "Nobody there to sign?", reasonLabel: "Where did you leave it, and why no signature?", reasonPlaceholder: "e.g. Nobody on site — left on pallets at the side of the house", needsPhoto: true },
          submitLabel: "Confirm delivery", done: "✓ Delivered and signed for — the roofer, crew and your manager have been told.",
        }}
      />
    </div>
  );
}

/** Counter / yard: the roofer's collecting — whoever collects signs for it at the counter. */
export function CollectForm({ id, facts, items }: HandoverProps) {
  return (
    <SignoffButton
      label={<>✍️ Handed over — get it signed</>}
      submit={(v) => collectSigned(id, v)}
      config={{
        title: "Sign for collection", intro: "Hand the screen to the person collecting.", facts, items,
        nameLabel: "Who's collecting?", rolePlaceholder: "e.g. Driver, Cairn Campbell",
        submitLabel: "Confirm collection", done: "✓ Collected and signed for — the roofer has been told.",
      }}
    />
  );
}

export function CancelForm({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState("");
  const { pending, err, run } = useAct();
  if (!open) return <button className={`${linkBtn} mt-2 text-bad`} onClick={() => setOpen(true)}>Cancel order…</button>;
  return (
    <div className="space-y-2">
      <input className={input} placeholder="Reason" value={why} onChange={(e) => setWhy(e.target.value)} />
      <button className={btnDanger} disabled={pending} onClick={() => run(() => moveOrder(id, "cancelled", { reason: why }))}>Cancel this order</button>
      <Err e={err} />
    </div>
  );
}

export function ReceiptForm({ id, lines }: { id: string; lines: { name: string; qty: number }[] }) {
  const [bad, setBad] = useState(false);
  const [note, setNote] = useState("");
  const [got, setGot] = useState(lines.map((l) => String(l.qty)));
  const { pending, err, run } = useAct();
  return (
    <div className="space-y-3 text-sm">
      <p>Check it in on site so the office and supplier know it all arrived.</p>
      {!bad ? (
        <div className="flex flex-wrap gap-2">
          <button className={btnPrimary} disabled={pending} onClick={() => run(() => confirmReceipt(id, true, ""))}>✓ All correct</button>
          <button className={btnDanger} onClick={() => setBad(true)}>Something&apos;s wrong</button>
        </div>
      ) : (
        <div className="space-y-2">
          {lines.map((l, i) => (
            <div key={i} className="flex items-center justify-between gap-2">
              <span className="min-w-0 flex-1 truncate" title={l.name}>{l.name}</span>
              <input aria-label={`Received ${l.name}`} className={field("w-24")} inputMode="numeric" value={got[i]} onChange={(e) => setGot(got.map((g, j) => (j === i ? e.target.value.replace(/\D/g, "") : g)))} />
            </div>
          ))}
          <textarea className={`${input} min-h-20 py-2`} placeholder="What's wrong? e.g. 2 ridge tiles cracked, 100 slates short" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button className={btnDanger} disabled={pending} onClick={() => run(() => confirmReceipt(id, false, note, got.map(Number)))}>Report problem to supplier</button>
            <button className={btnGhost} onClick={() => setBad(false)}>Back</button>
          </div>
        </div>
      )}
      <Err e={err} />
    </div>
  );
}

export function ResolveForm({ id }: { id: string }) {
  const [t, setT] = useState("");
  const { pending, err, run } = useAct();
  return (
    <div className="flex flex-wrap gap-2">
      <input className={field("flex-1")} placeholder="How it's fixed, e.g. 2 ridge tiles on tomorrow's van, credited" value={t} onChange={(e) => setT(e.target.value)} />
      <button className={btnPrimary} disabled={pending} onClick={() => run(() => resolveIssue(id, t))}>Resolve</button>
      <Err e={err} />
    </div>
  );
}

export function MessageForm({ id }: { id: string }) {
  const [t, setT] = useState("");
  const { pending, err, run } = useAct();
  return (
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(() => addMessage(id, t), () => setT("")); }}>
      <input className={input} placeholder="Message about this order…" value={t} onChange={(e) => setT(e.target.value)} />
      <button className={btnGhost} disabled={pending || !t.trim()}>Send</button>
      <Err e={err} />
    </form>
  );
}
