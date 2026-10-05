"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createPurchaseOrders } from "@/lib/actions";
import { Badge, btnPrimary } from "./ui";

type Row = { sku: string; name: string; vendor: string; unit: string; price: number; available: number; status: string; reason: string; qty: number; pack: number };

export function ReorderTable({ rows }: { rows: Row[] }) {
  const [pick, setPick] = useState<Record<string, { on: boolean; qty: string }>>(Object.fromEntries(rows.map((r) => [r.sku, { on: r.status !== "ok", qty: String(r.qty) }])));
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const chosen = rows.filter((r) => pick[r.sku]?.on && Number(pick[r.sku].qty) > 0);
  return (
    <div>
      <ul className="-mx-4 divide-y divide-edge">
        {rows.map((r) => (
          <li key={r.sku} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <input type="checkbox" className="size-5 accent-[var(--color-brand)]" aria-label={`Reorder ${r.name}`} checked={pick[r.sku].on} onChange={(e) => setPick({ ...pick, [r.sku]: { ...pick[r.sku], on: e.target.checked } })} />
            <div className="min-w-0 flex-1 basis-52">
              <div className="flex flex-wrap items-center gap-2 font-medium">{r.name} {r.status === "out" ? <Badge tone="red">Out</Badge> : <Badge tone="amber">Low</Badge>}</div>
              <div className="text-sm text-mute">{r.reason} · from {r.vendor}</div>
            </div>
            <label className="flex w-full items-center justify-end gap-2 text-sm sm:w-auto">
              Buy
              <input inputMode="numeric" className="min-h-10 w-24 rounded-lg border border-slate-400 px-2 text-right text-base tabular" value={pick[r.sku].qty} onChange={(e) => setPick({ ...pick, [r.sku]: { ...pick[r.sku], qty: e.target.value.replace(/\D/g, "") } })} />
              <span className="text-xs text-mute">packs of {r.pack}</span>
            </label>
          </li>
        ))}
      </ul>
      {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
      <button className={`${btnPrimary} mt-3`} disabled={pending || !chosen.length} onClick={() => start(async () => {
        setErr("");
        const r = await createPurchaseOrders(chosen.map((c) => ({ sku: c.sku, qty: Number(pick[c.sku].qty) })));
        if (!r.ok) setErr(r.error); else router.refresh();
      })}>Create purchase orders ({chosen.length} items, grouped by manufacturer)</button>
    </div>
  );
}
