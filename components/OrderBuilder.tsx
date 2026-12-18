"use client";
import { clock } from "@/lib/format";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { placeOrder } from "@/lib/actions";
import { estimate, KIT_LABEL, type KitType } from "@/lib/kits";
import type { Offer } from "@/lib/views";
import { Badge, Card, btnGhost, btnPrimary, field, input, label, linkBtn } from "./ui";

export type CatalogItem = { sku: string; name: string; category: string; unit: string; price: number; avail: "in" | "low" | "out"; left: number };

/** "slate" → "slates", "box" → "boxes", "kg" stays "kg". */
const plural = (u: string) => (u === "kg" ? "kg" : /(s|x|ch|sh)$/.test(u) ? `${u}es` : `${u}s`);
/** Bigger steps for things bought in hundreds. */
const stepFor = (u: string) => (u === "slate" || u === "tile" ? 50 : 1);
const gbp = (n: number) => n.toLocaleString("en-GB", { style: "currency", currency: "GBP" });
const tomorrow = () => new Date(clock() + 86_400_000).toISOString().slice(0, 10);

export function OrderBuilder({ jobs, initialJob, catalog: single, catalogs, offers, suppliers, initialSupplier, initialCart, roofers, mode, base, lastOrder, hidePrices = false }: {
  jobs?: { id: string; label: string; address: string; start?: string }[]; initialJob?: string;
  catalog?: CatalogItem[]; catalogs?: Record<string, CatalogItem[]>; offers?: Record<string, Offer[]>; suppliers?: { id: string; name: string }[]; initialSupplier?: string; initialCart?: Record<string, number>;
  roofers?: { id: string; name: string }[]; mode: "roofer" | "counter"; base: string; lastOrder?: Record<string, { sku: string; qty: number }[]>; hidePrices?: boolean; // only the owner sees money
}) {
  const [supplierId, setSupplierId] = useState(initialSupplier ?? suppliers?.[0]?.id ?? "");
  const catalog = useMemo(() => single ?? catalogs?.[supplierId] ?? [], [single, catalogs, supplierId]);
  const last = lastOrder?.[supplierId]?.filter((l) => catalog.some((c) => c.sku === l.sku));
  const [cart, setCart] = useState<Record<string, number>>(initialCart ?? {});
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const startJob = jobs?.find((j) => j.id === initialJob);
  const [jobId, setJobId] = useState(startJob?.id ?? "");
  const [f, setF] = useState({ rooferId: roofers?.[0]?.id ?? "", channel: "phone", jobRef: startJob?.label ?? "", siteAddress: startJob?.address ?? "", fulfilment: "delivery" as "delivery" | "collect", neededBy: startJob?.start && startJob.start > tomorrow() ? startJob.start : tomorrow(), window: "am" as "am" | "pm" | "any", notes: "" });
  const [kit, setKit] = useState({ type: "scotch-slate" as KitType, area: "", ridge: "" });
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  /** Best other supplier that has `qty` of this item in stock: trusted first, then nearest, then cheapest. */
  const altFor = (sku: string, qty: number) => {
    const list = (offers?.[sku] ?? []).filter((o) => o.supplierId !== supplierId && o.left >= Math.max(1, qty));
    return list.sort((a, b) => Number(b.trusted) - Number(a.trusted) || (a.miles ?? 999) - (b.miles ?? 999) || a.price - b.price)[0];
  };
  const miles = (m: number | null) => (m === null ? "" : m <= 1 ? "same town" : `${m} mi`);
  const cats = useMemo(() => ["All", ...new Set(catalog.map((c) => c.category))], [catalog]);
  const shown = catalog.filter((c) => (cat === "All" || c.category === cat) && (!q || `${c.name} ${c.sku}`.toLowerCase().includes(q.toLowerCase())));
  const lines = Object.entries(cart).filter(([, n]) => n > 0);
  const total = lines.reduce((s, [sku, n]) => s + (catalog.find((c) => c.sku === sku)?.price ?? 0) * n, 0);
  const setQty = (sku: string, n: number) => setCart((c) => ({ ...c, [sku]: Math.max(0, Math.min(100000, Math.floor(n) || 0)) }));
  // Change by a step using the latest value, so quick repeated taps all count.
  const bump = (sku: string, d: number) => setCart((c) => ({ ...c, [sku]: Math.max(0, Math.min(100000, (c[sku] ?? 0) + d)) }));
  const add = (ls: { sku: string; qty: number }[]) => setCart((c) => { const n = { ...c }; for (const l of ls) n[l.sku] = (n[l.sku] ?? 0) + l.qty; return n; });

  const submit = () => {
    setErr("");
    start(async () => {
      const r = await placeOrder({ ...f, jobId: jobId || undefined, supplierId: mode === "roofer" ? supplierId : undefined, channel: mode === "counter" ? (f.channel as "phone") : "app", rooferId: mode === "counter" ? f.rooferId : undefined, lines: lines.map(([sku, qty]) => ({ sku, qty })) });
      if (!r.ok) setErr(r.error);
      else if (r.id?.startsWith("HOLD-")) router.push(`${base}?held=${r.id}`); // waiting for the owner's OK
      else router.push(`${base}/${r.id}`);
    });
  };

  return (
    <div className="grid grid-cols-1 gap-5 pb-20 lg:grid-cols-[minmax(0,1fr)_380px] lg:pb-0">
      <div className="min-w-0 space-y-5">
        {suppliers && suppliers.length > 1 && (
          <Card>
            <label className={label} htmlFor="sup">Order from</label>
            <select id="sup" className={input} value={supplierId} onChange={(e) => {
              const next = e.target.value;
              const nextCat = catalogs?.[next] ?? [];
              setSupplierId(next);
              // keep what this supplier also sells; drop the rest
              setCart((c) => Object.fromEntries(Object.entries(c).filter(([sku]) => nextCat.some((x) => x.sku === sku))));
            }}>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <p className="mt-1 text-xs text-mute">Not sure who has it cheapest? Use <a href="/r/find" className="font-semibold text-brand">Find materials</a> to compare every supplier.</p>
          </Card>
        )}
        <Card title="Quick estimate from the roof">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_7rem_auto] sm:items-end">
            <div className="col-span-2 min-w-0 sm:col-span-1"><label className={label} htmlFor="kt">Job type</label>
              <select id="kt" className={input} value={kit.type} onChange={(e) => setKit({ ...kit, type: e.target.value as KitType })}>{Object.entries(KIT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div><label className={label} htmlFor="ka">{kit.type === "gutters" ? "Gutter m" : "Roof m²"}</label><input id="ka" inputMode="decimal" className={input} value={kit.area} onChange={(e) => setKit({ ...kit, area: e.target.value })} /></div>
            <div><label className={label} htmlFor="kr">{kit.type === "gutters" ? "Downpipes" : "Ridge m"}</label><input id="kr" inputMode="decimal" className={input} value={kit.ridge} onChange={(e) => setKit({ ...kit, ridge: e.target.value })} /></div>
            <button className={`${btnGhost} col-span-2 sm:col-span-1`} disabled={!Number(kit.area)} onClick={() => add(estimate(kit.type, Number(kit.area), Number(kit.ridge) || 0).filter((l) => catalog.some((c) => c.sku === l.sku)))}>Add to order</button>
          </div>
          <p className="mt-2 text-xs text-mute">Rough quantities with waste allowance. Check them before you send.</p>
          {last && last.length > 0 && <button className={`${linkBtn} mt-1 font-semibold text-brand`} onClick={() => add(last)}>↻ Repeat my last order from this supplier</button>}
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
                    {!hidePrices && <span>{gbp(c.price)} / {c.unit}</span>}
                    {c.avail === "in" ? <Badge tone="green">In stock · {c.left.toLocaleString("en-GB")} {plural(c.unit)} left</Badge> : c.avail === "low" ? <Badge tone="amber">Only {c.left.toLocaleString("en-GB")} {c.left === 1 ? c.unit : plural(c.unit)} left</Badge> : <Badge tone="red">Out of stock here</Badge>}
                  </div>
                  {offers && (c.avail === "out" || (cart[c.sku] ?? 0) > c.left) && (() => {
                    const alt = altFor(c.sku, Math.max(cart[c.sku] ?? 0, 1));
                    return alt ? (
                      <a href={`/r/orders/new?supplier=${alt.supplierId}&sku=${encodeURIComponent(c.sku)}&qty=${Math.max(1, cart[c.sku] ?? 1)}`} className="mt-1 inline-flex min-h-10 items-center rounded-md bg-good-tint px-2 text-xs font-semibold text-good">
                        In stock at {alt.short}{alt.trusted ? " ★" : ""} · {miles(alt.miles)}{hidePrices ? "" : ` · £${alt.price.toFixed(2)}`} → order there
                      </a>
                    ) : null;
                  })()}
                </div>
                {/* Quantity: label, − / + buttons, the unit, and the line total once something's entered */}
                <div className="flex w-full shrink-0 flex-col items-end sm:w-auto">
                  <label htmlFor={`q-${c.sku}`} className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-mute">Qty ({plural(c.unit)})</label>
                  <div className="flex items-center gap-1">
                    <button type="button" aria-label={`One less ${c.unit}`} className="grid size-10 place-items-center rounded-lg border border-edge text-lg font-bold disabled:opacity-40" disabled={!cart[c.sku]} onClick={() => bump(c.sku, -stepFor(c.unit))}>−</button>
                    <input id={`q-${c.sku}`} aria-label={`Quantity of ${c.name} in ${plural(c.unit)}`} inputMode="numeric" className={`${field("w-20")} text-center ${cart[c.sku] ? "border-brand font-semibold" : ""}`} value={cart[c.sku] || ""} placeholder="0" onChange={(e) => setQty(c.sku, Number(e.target.value.replace(/\D/g, "")))} />
                    <button type="button" aria-label={`One more ${c.unit}`} className="grid size-10 place-items-center rounded-lg border border-edge text-lg font-bold" onClick={() => bump(c.sku, stepFor(c.unit))}>+</button>
                  </div>
                  <span className="mt-0.5 min-h-4 text-xs tabular text-mute">{cart[c.sku] ? `${cart[c.sku].toLocaleString("en-GB")} ${cart[c.sku] === 1 ? c.unit : plural(c.unit)} ${hidePrices ? "" : ` = ${gbp(c.price * cart[c.sku])}`}` : hidePrices ? c.unit : `${gbp(c.price)} per ${c.unit}`}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div id="order-panel" className="min-w-0 scroll-mt-28 lg:sticky lg:top-28 lg:self-start">
        <Card title={`Order (${lines.length} item${lines.length === 1 ? "" : "s"})`}>
          {lines.length ? (
            <ul className="mb-4 space-y-1.5 text-sm">
              {lines.map(([sku, n]) => {
                const c = catalog.find((x) => x.sku === sku)!;
                const short = n > c.left;
                const alt = short && offers ? altFor(sku, n) : undefined;
                return (
                  <li key={sku} className="flex flex-wrap items-center justify-between gap-x-2">
                    <span className={`min-w-0 flex-1 truncate ${short ? "text-warn" : ""}`}><b>{n.toLocaleString("en-GB")} {n === 1 ? c.unit : plural(c.unit)}</b> · {c.name}</span>
                    <button className="-my-2 min-h-10 shrink-0 px-2 text-xs font-medium text-bad" onClick={() => setQty(sku, 0)} aria-label={`Remove ${c.name}`}>Remove</button>
                    {short && (
                      <span className="w-full text-xs text-warn">
                        {c.left > 0 ? `Only ${c.left} here` : "Out of stock here"}{alt ? <> — <a className="font-semibold text-good underline" href={`/r/orders/new?supplier=${alt.supplierId}&sku=${encodeURIComponent(sku)}&qty=${n}`}>{alt.short}{alt.trusted ? " ★" : ""} has {n} in stock ({miles(alt.miles)}{hidePrices ? "" : `, £${alt.price.toFixed(2)}`})</a></> : ". The supplier will confirm a date."}
                      </span>
                    )}
                  </li>
                );
              })}
              {!hidePrices && <li className="flex justify-between border-t border-edge pt-2 font-semibold"><span>Estimated total</span><span className="tabular">{gbp(total)}</span></li>}
            </ul>
          ) : <p className="mb-4 text-sm text-mute">Add materials from the list or use the estimate.</p>}

          <div className="space-y-3">
            {mode === "counter" && (
              <div className="grid grid-cols-2 gap-2">
                <div><label className={label} htmlFor="rf">Roofer</label><select id="rf" className={input} value={f.rooferId} onChange={(e) => setF({ ...f, rooferId: e.target.value })}>{roofers!.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
                <div><label className={label} htmlFor="ch">Came in by</label><select id="ch" className={input} value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}><option value="phone">Phone</option><option value="counter">At the counter</option><option value="email">Email</option></select></div>
              </div>
            )}
            {jobs && jobs.length > 0 && (
              <div><label className={label} htmlFor="jb">For job</label>
                <select id="jb" className={input} value={jobId} onChange={(e) => {
                  const j = jobs.find((x) => x.id === e.target.value);
                  setJobId(e.target.value);
                  if (j) setF((v) => ({ ...v, jobRef: j.label, siteAddress: j.address }));
                }}>
                  <option value="">Not for a specific job</option>
                  {jobs.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}
                </select>
              </div>
            )}
            <div><label className={label} htmlFor="jr">Job reference</label><input id="jr" className={input} value={f.jobRef} onChange={(e) => setF({ ...f, jobRef: e.target.value })} placeholder="e.g. CC-514 Smith re-slate" /></div>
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
            <button className={`${btnPrimary} w-full`} data-guide={lines.length ? "Check the items, job and date — then send the order" : "Add items with + and – first"} data-guide-p={lines.length ? "2" : "1"} disabled={pending || !lines.length} onClick={submit}>{pending ? "Sending…" : mode === "counter" ? "Log order" : "Send order to supplier"}</button>
          </div>
        </Card>
      </div>
      {lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t border-edge bg-white px-4 py-2.5 shadow-[0_-4px_12px_rgba(0,0,0,0.08)] lg:hidden">
          <span className="min-w-0 flex-1 text-sm"><b>{lines.length} item{lines.length === 1 ? "" : "s"}</b>{hidePrices ? "" : ` · ${gbp(total)}`}</span>
          <a href="#order-panel" className={btnPrimary}>Review &amp; send ↓</a>
        </div>
      )}
    </div>
  );
}
