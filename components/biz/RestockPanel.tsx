"use client";
// "Running low on site": what the site still needs, and the order that's already filled in — one tap to approve delivery.
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { SiteStatus } from "@/lib/biz/sitematerials";
import { approveSiteDelivery, askOfficeToApprove } from "@/lib/biz/sitematerials-actions";

const gbp = (n: number) => n.toLocaleString("en-GB", { style: "currency", currency: "GBP" });
const n = (x: number) => x.toLocaleString("en-GB");
// Same text on the server and in the browser (toLocaleDateString punctuation differs between engines)
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayName = (d: string) => { const t = new Date(`${d}T12:00:00Z`); return `${DAYS[t.getUTCDay()]} ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`; };
const NO_S = new Set(["kg", "g", "m", "mm", "ml", "l"]); // measures don't take an "s"
const plural = (u: string, q: number) => (q === 1 || !u || u.endsWith("s") || NO_S.has(u) ? u : `${u}s`);

export function RestockPanel({ s, canApprove, compact = false, showPrices = true }: { s: SiteStatus; canApprove: boolean; compact?: boolean; showPrices?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [edit, setEdit] = useState(false);
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(s.drafts.flatMap((d) => d.lines.map((l) => [`${d.supplierId}|${l.sku}`, String(l.qty)]))));
  // The amount actually sent for each line (blank/negative/decimals/huge are cleaned the same way the server does)
  const amount = (supplierId: string, l: { sku: string; qty: number }) => { const v = qty[`${supplierId}|${l.sku}`]; return v === undefined ? l.qty : Math.max(0, Math.min(100000, Math.floor(Number(v) || 0))); };
  const total = s.drafts.reduce((t, d) => t + d.lines.reduce((x, l) => x + l.price * amount(d.supplierId, l), 0), 0);
  const changed = s.drafts.some((d) => d.lines.some((l) => amount(d.supplierId, l) !== l.qty));

  const approve = () => start(async () => {
    setMsg(null);
    const edits = changed ? s.drafts.map((d) => ({ supplierId: d.supplierId, lines: d.lines.map((l) => ({ sku: l.sku, qty: amount(d.supplierId, l) })) })) : undefined;
    const r = await approveSiteDelivery(s.jobId, edits);
    if (r.ok) {
      const all = (r.id ?? "").split(", ").filter(Boolean), heldN = all.filter((x) => x.startsWith("HOLD-")).length, held = heldN > 0 && heldN === all.length;
      const text = held ? `🛡️ ${s.ref}: sent to the owner to OK first (big order or a likely repeat) — it goes to the supplier as soon as they approve.` : `✓ Delivery approved for ${s.ref} — ${r.id} sent to the supplier, due ${dayName(s.neededBy)} morning. The crew have been told.${heldN ? ` (${heldN} part${heldN === 1 ? "" : "s"} waiting for the owner's OK first.)` : ""}`;
      setMsg({ ok: true, text });
      window.dispatchEvent(new CustomEvent("rl-toast", { detail: text })); // stays visible after the site drops off the "running low" list
      router.refresh();
    }
    else setMsg({ ok: false, text: r.error });
  });
  const ask = () => start(async () => {
    const r = await askOfficeToApprove(s.jobId);
    setMsg(r.ok ? { ok: true, text: "✓ The office has been asked to approve the delivery." } : { ok: false, text: r.error });
  });

  return (
    <div className={`rounded-xl border p-3 text-sm ${s.urgent ? "border-red-300 bg-bad-tint/60" : "border-amber-300 bg-warn-tint/70"}`}>
      <p className="font-semibold">{s.urgent ? "⚠️ Running low on site" : "⚠️ Will run short"} — {s.shortLines.length} item{s.shortLines.length === 1 ? "" : "s"} needed</p>
      <ul className="mt-1.5 space-y-1">
        {s.shortLines.map((l) => (
          <li key={l.sku} className="flex flex-wrap items-baseline gap-x-2">
            <b className="tabular">{n(l.short)} {plural(l.unit, l.short)}</b><span className="min-w-0 flex-1">{l.name}</span>
            {!compact && <span className="basis-full text-xs text-mute">job needs {n(l.needed)} · delivered {n(l.delivered)}{l.coming ? ` · ${n(l.coming)} on the way` : ""}</span>}
          </li>
        ))}
      </ul>

      {s.drafts.length > 0 ? (
        <div className="mt-2 rounded-lg bg-card p-2.5 ring-1 ring-edge">
          <p className="text-xs font-semibold uppercase tracking-wide text-mute">Order ready to send</p>
          {s.drafts.map((d) => (
            <div key={d.supplierId} className="mt-1.5">
              <p><span className="font-semibold" style={{ color: d.color }}>{d.supplier}</span>{d.trusted ? " ★" : ""} <span className="text-mute">· {d.lines.length} item{d.lines.length === 1 ? "" : "s"}{d.miles != null ? ` · ${Math.round(d.miles)} mi` : ""}</span></p>
              {edit && (
                <ul className="mt-1 space-y-1">
                  {d.lines.map((l) => (
                    <li key={l.sku} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <input aria-label={`Quantity of ${l.name}`} type="number" inputMode="numeric" min={0} value={qty[`${d.supplierId}|${l.sku}`] ?? String(l.qty)} onChange={(e) => setQty({ ...qty, [`${d.supplierId}|${l.sku}`]: e.target.value })} className="min-h-10 w-24 rounded-lg border border-edge bg-card px-2 text-base tabular" />
                      <span className="text-xs font-semibold">{plural(l.unit, 2)}</span>
                      <span className="basis-full text-xs">{l.name}{!l.inStock && <b className="text-warn"> · not enough in stock — they&apos;ll reserve it</b>}</span>
                    </li>
                  ))}
                </ul>
              )}
              {!edit && d.lines.some((l) => !l.inStock) && <p className="text-xs text-warn">Some items aren&apos;t fully in stock yet — the supplier reserves them from their next delivery.</p>}
            </div>
          ))}
          <p className="mt-1.5 text-xs text-mute">Delivered to {s.address} · {dayName(s.neededBy)} morning{showPrices ? ` · ${gbp(total)} ex VAT` : ""}</p>
        </div>
      ) : <p className="mt-2 text-xs text-mute">No supplier on the network stocks these items right now — order by phone.</p>}

      {msg && <p className={`mt-2 font-semibold ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</p>}
      {!msg?.ok && s.drafts.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {canApprove ? (
            <>
              <button type="button" data-guide="This site is running low — the order is already filled in: check it and tap “Approve delivery”" data-guide-p="2" disabled={pending} onClick={approve} className="inline-flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-lg bg-brand px-4 font-semibold text-white disabled:opacity-60">{pending ? "Sending…" : "✓ Approve delivery"}</button>
              <button type="button" onClick={() => setEdit(!edit)} className="inline-flex min-h-11 items-center rounded-lg border border-edge bg-card px-3 font-semibold">{edit ? "Done editing" : "Change quantities"}</button>
            </>
          ) : (
            <button type="button" disabled={pending} onClick={ask} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg bg-brand px-4 font-semibold text-white disabled:opacity-60">{pending ? "Sending…" : "Ask the office to approve"}</button>
          )}
          {compact && <Link href={`/r/jobs/${s.jobId}/restock`} className="inline-flex min-h-11 items-center px-1 font-semibold text-brand">Full details →</Link>}
        </div>
      )}
    </div>
  );
}
