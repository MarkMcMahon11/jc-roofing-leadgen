"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { approvePo, setPoStatus } from "@/lib/actions";
import { btnDanger, btnPrimary } from "./ui";

type Line = { sku: string; name: string; qty: number; pack: number; inYard: number; left: number; reason: string; cost: number };

export function ApprovePo({ id, lines }: { id: string; lines: Line[] }) {
  const [q, setQ] = useState(lines.map((l) => String(l.qty)));
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const total = lines.reduce((s, l, i) => s + l.cost * (Number(q[i]) || 0), 0);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => start(async () => { setErr(""); const r = await fn(); if (!r.ok) setErr(r.error ?? "Error"); else router.refresh(); });
  return (
    <div>
      <ul className="-mx-4 divide-y divide-edge">
        {lines.map((l, i) => (
          <li key={l.sku} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs font-semibold text-white">{l.sku}</span>
            <div className="min-w-0 flex-1 basis-52">
              <div className="font-medium">{l.name}</div>
              <div className="text-xs text-mute">{l.inYard} in yard · <b className={l.left <= 0 ? "text-bad" : "text-warn"}>{l.left} left</b> · {l.reason}</div>
            </div>
            <label className="flex items-center gap-2 text-sm">Buy
              <input inputMode="numeric" aria-label={`Quantity of ${l.name}`} className="min-h-10 w-24 rounded-lg border border-slate-400 px-2 text-right text-base tabular" value={q[i]} onChange={(e) => setQ(q.map((x, j) => (j === i ? e.target.value.replace(/\D/g, "") : x)))} />
            </label>
            <span className="w-full text-right text-xs text-mute sm:w-auto">packs of {l.pack}</span>
          </li>
        ))}
      </ul>
      {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className={btnPrimary} disabled={pending} onClick={() => run(() => approvePo(id, q.map((x) => Number(x) || 0)))}>✓ Approve &amp; order</button>
        <button className={btnDanger} disabled={pending} onClick={() => { if (confirm("Don't order these? They won't be suggested again for 7 days.")) run(() => setPoStatus(id, "cancelled")); }}>Not now</button>
        <span className="ml-auto text-sm text-mute">Est. cost ~£{Math.round(total).toLocaleString("en-GB")}</span>
      </div>
    </div>
  );
}
