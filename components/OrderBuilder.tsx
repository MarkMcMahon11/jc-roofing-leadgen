"use client";
import { clock } from "@/lib/format";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { placeOrder } from "@/lib/actions";
import { estimate, KIT_LABEL, type KitType } from "@/lib/kits";
import { Badge, Card, btnGhost, btnPrimary, field, input, label, linkBtn } from "./ui";

export type CatalogItem = { sku: string; name: string; category: string; unit: string; price: number; avail: "in" | "low" | "out"; left: number };

const gbp = (n: number) => n.toLocaleString("en-GB", { style: "currency", currency: "GBP" });
const tomorrow = () => new Date(clock() + 86_400_000).toISOString().slice(0, 10);

export function OrderBuilder({ catalog, roofers, mode, base, lastOrder }: {
  catalog: CatalogItem[]; roofers?: { id: string; name: string }[]; mode: "roofer" | "counter"; base: string; lastOrder?: { sku: string; qty: number }[];
}) {
  const [cart, setCart] = useState<Record<string, number>>({});
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const [f, setF] = useState({ rooferId: roofers?.[0]?.id ?? "", channel: "phone", jobRef: "", siteAddress: "", fulfilment: "delivery" as "delivery" | "collect", neededBy: tomorrow(), window: "am" as "am" | "pm" | "any", notes: "" });
  const [kit, setKit] = useState({ type: "scotch-slate" as KitType, area: "", ridge: "" });
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  const cats = useMemo(() => ["All", ...new Set(catalog.map((c) => c.category))], [catalog]);
  const shown = catalog.filter((c) => (cat === "All" || c.category === cat) && (!q || `${c.name} ${c.sku}`.toLowerCase().includes(q.toLowerCase())));
  const lines = Object.entries(cart).filter(([, n]) => n > 0);
  const total = lines.reduce((s, [sku, n]) => s + (catalog.find((c) => c.sku === sku)?.price ?? 0) * n, 0);
  const setQty = (sku: string, n: number) => setCart((c) => ({ ...c, [sku]: Math.max(0, Math.min(100000, Math.floor(n) || 0)) }));
  const add = (ls: { sku: string; qty: number }[]) => setCart((c) => { const n = { ...c }; for (const l of ls) n[l.sku] = (n[l.sku] ?? 0) + l.qty; return n; });

  const submit = () => {
    setErr("");
    start(async () => {
      const r = await placeOrder({ ...f, channel: mode === "counter" ? (f.channel as "phone") : "app", rooferId: mode === "counter" ? f.rooferId : undefined, lines: lines.map(([sku, qty]) => ({ sku, qty })) });
      if (!r.ok) setErr(r.error);
      else router.push(`${base}/${r.id}`);
    });
  };

  return (
    <div className="grid grid-cols-1 gap-5 pb-20 lg:grid-cols-[minmax(0,1fr)_380px] lg:pb-0">
      <div className="min-w-0 space-y-5">
        <Card title="Quick estimate from the roof">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_7rem_auto] sm:items-end">
            <div className="col-span-2 min-w-0 sm:col-span-1"><label className={label} htmlFor="kt">Job type</label>
              <select id="kt" className={input} value={kit.type} onChange={(e) => setKit({ ...kit, type: e.target.value as KitType })}>{Object.entries(KIT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div><label className={label} htmlFor="ka">{kit.type === "gutters" ? "Gutter m" : "Roof m²"}</label><input id="ka" inputMode="decimal" className={input} value={kit.area} onChange={(e) => setKit({ ...kit, area: e.target.value })} /></div>
            <div><label className={label} htmlFor="kr">{kit.type === "gutters" ? "Downpipes" : "Ridge m"}</label><input id="kr" inputMode="decimal" className={input} value={kit.ridge} onChange={(e) => setKit({ ...kit, ridge: e.target.value })} /></div>
            <button className={`${btnGhost} col-span-2 sm:col-span-1`} disabled={!Number(kit.area)} onClick={() => add(estimate(kit.type, Number(kit.area), Number(kit.ridge) || 0))}>Add to order</button>
          </div>
          <p className="mt-2 text-xs text-mute">Rough quantities with waste allowance. Check them before you send.</p>
          {lastOrder && lastOrder.length > 0 && <button className={`${linkBtn} mt-1 font-semibold text-brand`} onClick={() => add(lastOrder)}>↻ Repeat my last order</button>}
        </Card>

        <Card title="Materials">
          <div className="mb-3 flex flex-wrap gap-2">
            <input className={`${input} sm:max-w-xs`} placeholder="Search slates, lead, batten…" value={q} onChange={(e) => setQ(e.target.value)} />
            <select aria-label="Category" className={field("w-full sm:w-auto")} value={cat} onChange={(e) => setCat(e.target.value)}>{cats.map((c) => <option key={c}>{c}</option>)}</select>
          </div>
          <ul className="-mx-4 divide-y divide-edge">
            {shown.map((c) => (
              <li key={c.sku} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="font-medium"><span className="mr-1.5 whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">{c.sku}</span>{c.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-mute">
                    <span>{gbp(c.price)} / {c.unit}</span>
                    {c.avail === "in" ? <Badge tone="green">In stock</Badge> : c.avail === "low" ? <Badge tone="amber">Only {c.left} left</Badge> : <Badge tone="red">Out — we&apos;ll confirm a date</Badge>}
                  </div>
                </div>
                <input aria-label={`Quantity of ${c.name}`} inputMode="numeric" className={`${field("w-24")} shrink-0 text-right`} value={cart[c.sku] || ""} placeholder="0" onChange={(e) => setQty(c.sku, Number(e.target.value.replace(/\D/g, "")))} />
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div id="order-panel" className="min-w-0 scroll-mt-28 lg:sticky lg:top-28 lg:self-start">
        <Card title={`Order (${lines.length} items)`}>
          {lines.length ? (
            <ul className="mb-4 space-y-1.5 text-sm">
              {lines.map(([sku, n]) => {
                const c = catalog.find((x) => x.sku === sku)!;
                return (
                  <li key={sku} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate">{n} × {c.name}</span>
                    <button className="-my-2 min-h-10 shrink-0 px-2 text-xs font-medium text-bad" onClick={() => setQty(sku, 0)} aria-label={`Remove ${c.name}`}>Remove</button>
                  </li>
                );
              })}
              <li className="flex justify-between border-t border-edge pt-2 font-semibold"><span>Estimated total</span><span className="tabular">{gbp(total)}</span></li>
            </ul>
          ) : <p className="mb-4 text-sm text-mute">Add materials from the list or use the estimate.</p>}

          <div className="space-y-3">
            {mode === "counter" && (
              <div className="grid grid-cols-2 gap-2">
                <div><label className={label} htmlFor="rf">Roofer</label><select id="rf" className={input} value={f.rooferId} onChange={(e) => setF({ ...f, rooferId: e.target.value })}>{roofers!.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
                <div><label className={label} htmlFor="ch">Came in by</label><select id="ch" className={input} value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}><option value="phone">Phone</option><option value="counter">At the counter</option><option value="email">Email</option></select></div>
              </div>
            )}
            <div><label className={label} htmlFor="jr">Job reference</label><input id="jr" className={input} value={f.jobRef} onChange={(e) => setF({ ...f, jobRef: e.target.value })} placeholder="e.g. JC-514 Smith re-slate" /></div>
            <div className="flex gap-2" role="radiogroup" aria-label="Delivery or collect">
              {(["delivery", "collect"] as const).map((x) => (
                <button key={x} role="radio" aria-checked={f.fulfilment === x} className={`${f.fulfilment === x ? btnPrimary : btnGhost} flex-1`} onClick={() => setF({ ...f, fulfilment: x })}>{x === "delivery" ? "Deliver to site" : "Collect from yard"}</button>
              ))}
            </div>
            {f.fulfilment === "delivery" && <div><label className={label} htmlFor="sa">Site address</label><input id="sa" className={input} value={f.siteAddress} onChange={(e) => setF({ ...f, siteAddress: e.target.value })} placeholder="House number, street, town" /></div>}
            <div className="grid grid-cols-2 gap-2">
              <div><label className={label} htmlFor="nb">Needed</label><input id="nb" type="date" className={input} value={f.neededBy} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setF({ ...f, neededBy: e.target.value })} /></div>
              <div><label className={label} htmlFor="wn">When</label><select id="wn" className={input} value={f.window} onChange={(e) => setF({ ...f, window: e.target.value as "am" })}><option value="am">Morning</option><option value="pm">Afternoon</option><option value="any">Any time</option></select></div>
            </div>
            <div><label className={label} htmlFor="nt">Notes for the yard / driver</label><textarea id="nt" className={`${input} min-h-16 py-2`} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Access, crane off-load, call on arrival…" /></div>
            {err && <p role="alert" className="text-sm text-bad">{err}</p>}
            <button className={`${btnPrimary} w-full`} disabled={pending || !lines.length} onClick={submit}>{pending ? "Sending…" : mode === "counter" ? "Log order" : "Send order to supplier"}</button>
          </div>
        </Card>
      </div>
      {lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t border-edge bg-white px-4 py-2.5 shadow-[0_-4px_12px_rgba(0,0,0,0.08)] lg:hidden">
          <span className="min-w-0 flex-1 text-sm"><b>{lines.length} items</b> · {gbp(total)}</span>
          <a href="#order-panel" className={btnPrimary}>Review &amp; send ↓</a>
        </div>
      )}
    </div>
  );
}
