"use client";
// "Order again" — shown wherever stock is running low. Opens a quantity box (pre-filled with the suggested amount,
// in the manufacturer's pack size) and orders it in one tap; staff who aren't the manager send it for approval.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { orderAgain } from "@/lib/biz/reorder-actions";

export type AgainLine = { sku: string; name: string; unit: string; qty: number; pack: number };

export function OrderAgainButton({ lines, manager, label, onOrder = 0, compact = false }: { lines: AgainLine[]; manager: boolean; label?: string; onOrder?: number; compact?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(lines.map((l) => [l.sku, String(Math.max(l.qty, l.pack, 1))])));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  if (!lines.length) return null;
  const send = () => start(async () => {
    const r = await orderAgain(lines.map((l) => ({ sku: l.sku, qty: Math.min(1_000_000, Math.floor(Number(qty[l.sku]) || 0)) })).filter((l) => l.qty > 0));
    if (r.ok) { setMsg({ ok: true, text: manager ? `✓ Ordered — ${r.id}` : `✓ Sent — ${r.id}` }); setOpen(false); router.refresh(); }
    else setMsg({ ok: false, text: r.error });
  });
  const text = label ?? (onOrder > 0 ? "Order more" : "Order again");
  return (
    <div className={`relative z-[1] ${open ? "w-full basis-full" : compact ? "inline-block" : ""}`} onClick={(e) => e.stopPropagation()}>
      {!open && (
        <button type="button" onClick={() => { setQty(Object.fromEntries(lines.map((l) => [l.sku, String(Math.max(l.qty, l.pack, 1))]))); setOpen(true); setMsg(null); }} className={`inline-flex min-h-10 items-center gap-1 whitespace-nowrap rounded-lg px-3 text-sm font-semibold ${onOrder > 0 ? "border border-edge text-ink" : "bg-amber-500 text-slate-950 hover:bg-amber-400"}`}>
          🔁 {text}
        </button>
      )}
      {open && (
        <div className="mt-1 w-full min-w-[15rem] max-w-sm rounded-xl border border-edge bg-card p-3 text-left text-sm shadow-lg">
          {onOrder > 0 && <p className="mb-2 text-xs text-mute">{onOrder.toLocaleString("en-GB")} already on order.</p>}
          <ul className="space-y-2">
            {lines.map((l) => (
              <li key={l.sku}>
                <label className="block text-xs font-semibold">{l.name}
                  <span className="mt-1 flex items-center gap-2">
                    <input type="number" inputMode="numeric" min={l.pack} step={l.pack} value={qty[l.sku]} onChange={(e) => setQty({ ...qty, [l.sku]: e.target.value })} className="min-h-10 w-28 rounded-lg border border-edge bg-card px-2 text-base tabular" />
                    <span className="text-mute">{l.unit}s{l.pack > 1 ? ` · packs of ${l.pack.toLocaleString("en-GB")}` : ""}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={pending} onClick={send} className="inline-flex min-h-10 flex-1 items-center justify-center rounded-lg bg-brand px-3 font-semibold text-white disabled:opacity-60">{pending ? "Ordering…" : manager ? "Order now" : "Send to manager"}</button>
            <button type="button" onClick={() => setOpen(false)} className="inline-flex min-h-10 items-center rounded-lg border border-edge px-3 font-semibold">Cancel</button>
          </div>
          {!manager && <p className="mt-2 text-xs text-mute">The manager gets it as a purchase order to approve.</p>}
        </div>
      )}
      {msg && <p className={`mt-1 text-xs font-semibold ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</p>}
    </div>
  );
}
