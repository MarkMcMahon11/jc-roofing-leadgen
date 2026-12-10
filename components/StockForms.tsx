"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { adjustStock, updateProduct, type Result } from "@/lib/actions";
import { Card, btnGhost, btnPrimary, input, label } from "./ui";
import type { Role } from "@/lib/types";

type P = { minLevel: number; leadDays: number; location: string; price: number; restockPack: number };

export function StockForms({ sku, role, product }: { sku: string; role: Role; product: P }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const router = useRouter();
  const run = (fn: () => Promise<Result>, ok: string) => start(async () => {
    const r = await fn();
    setMsg(r.ok ? { ok: true, t: ok } : { ok: false, t: r.error });
    if (r.ok) router.refresh();
  });
  const [count, setCount] = useState("");
  const [adj, setAdj] = useState({ qty: "", note: "" });
  const [p, setP] = useState({ ...product, price: String(product.price), minLevel: String(product.minLevel), leadDays: String(product.leadDays), restockPack: String(product.restockPack) });
  return (
    <div className="space-y-5">
      {msg && <p role="status" className={`rounded-lg p-2 text-sm ${msg.ok ? "bg-good-tint text-good" : "bg-bad-tint text-bad"}`}>{msg.t}</p>}
      <Card title="Count it">
        <label className={label} htmlFor="cnt">How many are physically in the yard?</label>
        <div className="flex gap-2">
          <input id="cnt" className={input} inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))} />
          <button className={btnPrimary} disabled={pending || count === ""} onClick={() => run(() => adjustStock(sku, "count", Number(count), ""), "Count saved — stock corrected.")}>Save</button>
        </div>
      </Card>
      {role === "manager" && (
        <>
          <Card title="Adjust (damaged, found, returned)">
            <div className="space-y-2">
              <input className={input} inputMode="numeric" placeholder="e.g. -20 or 15" value={adj.qty} onChange={(e) => setAdj({ ...adj, qty: e.target.value.replace(/[^\d-]/g, "") })} aria-label="Adjustment quantity" />
              <input className={input} placeholder="Reason" value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} aria-label="Reason" />
              <button className={btnGhost} disabled={pending} onClick={() => run(() => adjustStock(sku, "adjust", Number(adj.qty), adj.note), "Adjustment saved.")}>Save adjustment</button>
            </div>
          </Card>
          <Card title="Item settings">
            <div className="grid grid-cols-2 gap-2">
              {([["location", "Bay"], ["price", "Price £"], ["minLevel", "Minimum level"], ["leadDays", "Lead time (days)"], ["restockPack", "Buy in packs of"]] as const).map(([k, l]) => (
                <div key={k}><label className={label} htmlFor={k}>{l}</label><input id={k} className={input} value={p[k]} onChange={(e) => setP({ ...p, [k]: e.target.value })} /></div>
              ))}
            </div>
            <button className={`${btnPrimary} mt-3`} disabled={pending} onClick={() => run(() => updateProduct(sku, { location: p.location, price: Number(p.price), minLevel: Number(p.minLevel), leadDays: Number(p.leadDays), restockPack: Number(p.restockPack) }), "Saved.")}>Save settings</button>
          </Card>
        </>
      )}
    </div>
  );
}
