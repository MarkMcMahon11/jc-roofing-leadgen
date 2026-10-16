"use client";
// Owner / office: the job's real materials list. Change amounts, add or remove items, or go back to the suggested list.
// "Running low" and the ready-made delivery orders use this list straight away.
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setJobMaterials } from "@/lib/biz/sitematerials-actions";

export type CatalogItem = { sku: string; name: string; unit: string; category: string };
type Row = { sku: string; qty: string };

const NO_S = new Set(["kg", "g", "m", "mm", "ml", "l"]); // measures don't take an "s"
const plural = (u: string) => (!u || u.endsWith("s") || NO_S.has(u) ? u : `${u}s`);

export function MaterialsEditor({ jobId, current, suggested, catalog, custom, by }: { jobId: string; current: { sku: string; qty: number }[]; suggested: { sku: string; qty: number }[]; catalog: CatalogItem[]; custom: boolean; by?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>(() => current.map((l) => ({ sku: l.sku, qty: String(l.qty) })));
  const [add, setAdd] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const item = useMemo(() => new Map(catalog.map((c) => [c.sku, c])), [catalog]);
  const groups = useMemo(() => [...new Set(catalog.map((c) => c.category))].sort(), [catalog]);

  const reset = (to: { sku: string; qty: number }[]) => setRows(to.map((l) => ({ sku: l.sku, qty: String(l.qty) })));
  const save = (lines: { sku: string; qty: number }[], done: string) => start(async () => {
    setMsg(null);
    const r = await setJobMaterials(jobId, lines);
    if (r.ok) { setMsg({ ok: true, text: done }); setOpen(false); router.refresh(); }
    else setMsg({ ok: false, text: r.error });
  });
  const clean = () => rows.map((r) => ({ sku: r.sku, qty: Math.floor(Number(r.qty)) })).filter((r) => r.sku && r.qty > 0);
  const bad = rows.some((r) => !(Number.isInteger(Number(r.qty)) && Number(r.qty) > 0));

  if (!open) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-mute">{custom ? `Materials list set by ${by ?? "the office"}.` : "This list is estimated from the job type and price — set the real one."}</span>
        <button type="button" onClick={() => { reset(current); setOpen(true); setMsg(null); }} className="inline-flex min-h-10 items-center rounded-lg border border-edge bg-card px-3 font-semibold">✏️ Edit materials list</button>
        {msg && <span className={`font-semibold ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</span>}
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-edge bg-card p-3 text-sm">
      <p className="font-semibold">Materials this whole job needs</p>
      <p className="text-xs text-mute">Enter the totals for the job, not what&apos;s left — deliveries already made are counted automatically.</p>
      <ul className="mt-2 space-y-2">
        {rows.map((r, i) => {
          const it = item.get(r.sku);
          return (
            <li key={`${r.sku}-${i}`} className="flex flex-wrap items-center gap-2">
              <input aria-label={`Amount of ${it?.name ?? r.sku}`} type="number" inputMode="numeric" min={1} value={r.qty} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, qty: e.target.value } : x)))} className="min-h-10 w-24 rounded-lg border border-edge bg-card px-2 text-base tabular" />
              <span className="text-xs font-semibold text-mute">{plural(it?.unit ?? "")}</span>
              <span className="min-w-0 flex-1 basis-40">{it?.name ?? r.sku} <span className="font-mono text-[11px] text-mute">{r.sku}</span></span>
              <button type="button" aria-label={`Remove ${it?.name ?? r.sku}`} onClick={() => setRows(rows.filter((_, k) => k !== i))} className="grid size-10 place-items-center rounded-lg border border-edge text-mute hover:text-bad">✕</button>
            </li>
          );
        })}
        {!rows.length && <li className="text-mute">No items — saving an empty list goes back to the suggested list.</li>}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <select aria-label="Add an item" value={add} onChange={(e) => setAdd(e.target.value)} className="min-h-10 min-w-0 flex-1 basis-56 rounded-lg border border-edge bg-card px-2">
          <option value="">+ Add an item…</option>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {catalog.filter((c) => c.category === g && !rows.some((r) => r.sku === c.sku)).map((c) => <option key={c.sku} value={c.sku}>{c.name} ({c.sku})</option>)}
            </optgroup>
          ))}
        </select>
        <button type="button" disabled={!add} onClick={() => { setRows([...rows, { sku: add, qty: "1" }]); setAdd(""); }} className="inline-flex min-h-10 items-center rounded-lg border border-edge px-3 font-semibold disabled:opacity-50">Add</button>
      </div>
      {msg && !msg.ok && <p className="mt-2 font-semibold text-bad">{msg.text}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={pending || bad} onClick={() => save(clean(), "✓ Materials list saved — running low and orders now use it.")} className="inline-flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-lg bg-brand px-4 font-semibold text-white disabled:opacity-60">{pending ? "Saving…" : "Save list"}</button>
        <button type="button" onClick={() => reset(suggested)} className="inline-flex min-h-11 items-center rounded-lg border border-edge px-3 font-semibold">Use suggested list</button>
        {custom && <button type="button" disabled={pending} onClick={() => save([], "✓ Back to the suggested list.")} className="inline-flex min-h-11 items-center rounded-lg border border-edge px-3 font-semibold">Clear my list</button>}
        <button type="button" onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center px-2 font-semibold text-mute">Cancel</button>
      </div>
      {bad && <p className="mt-1 text-xs text-bad">Every amount must be a whole number from 1 — or remove the item.</p>}
    </div>
  );
}
