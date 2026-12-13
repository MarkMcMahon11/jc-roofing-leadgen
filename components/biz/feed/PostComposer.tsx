"use client";
// Share something on the Network feed: news (anyone who can post) or, for a supplier's manager, a deal on their products.
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Megaphone, Newspaper, Tag, X } from "lucide-react";
import { createPost } from "@/lib/biz/post-actions";

type P = { sku: string; name: string; unit: string; price: number; category: string };
const box = "min-h-11 w-full rounded-xl border border-edge bg-card px-3 text-base focus:border-brand focus:outline-none";
const lab = "mb-1 block text-sm font-semibold";
const iso = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Europe/London" }); // YYYY-MM-DD, UK date

export function PostComposer({ canDeal, products = [], showPrices = false, who }: { canDeal: boolean; products?: P[]; showPrices?: boolean; who: string }) {
  const [kind, setKind] = useState<"" | "news" | "deal">("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [skus, setSkus] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [offKind, setOffKind] = useState<"percent" | "price" | "none">("percent");
  const [offValue, setOffValue] = useState("10");
  const [now] = useState(() => Date.now());
  const [endsOn, setEndsOn] = useState(() => iso(now + 14 * 86_400_000));
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  const cats = useMemo(() => [...new Set(products.map((p) => p.category))].sort(), [products]);
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t.length < 2 ? [] : products.filter((p) => !skus.includes(p.sku) && `${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(t)).slice(0, 8);
  }, [q, products, skus]);
  const picked = skus.map((s) => products.find((p) => p.sku === s)).filter((p): p is P => !!p);
  const reset = () => { setKind(""); setTitle(""); setBody(""); setLink(""); setSkus([]); setQ(""); setErr(""); };
  const submit = () => start(async () => {
    setErr("");
    const r = await createPost({ kind, title, body, link, skus, offKind, offValue: Number(offValue) || 0, endsOn: kind === "deal" ? endsOn : undefined });
    if (!r.ok) { setErr(r.error); return; }
    reset();
    router.refresh();
  });

  if (!kind) {
    return (
      <section className="surface flex flex-wrap items-center gap-3 p-4" aria-label="Post to the feed">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand"><Megaphone size={20} /></span>
        <p className="min-w-0 flex-1 text-sm"><b className="block">Share with the network</b><span className="text-mute">{canDeal ? "Post a deal for roofing companies, or news." : "News, a job you're proud of, a heads-up for the trade."}</span></p>
        <div className="flex flex-wrap gap-2">
          {canDeal && <button type="button" onClick={() => setKind("deal")} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-white shadow-sm" style={{ background: "linear-gradient(135deg,#f59e0b,#ef4444)" }}><Tag size={16} aria-hidden />Post a deal</button>}
          <button type="button" onClick={() => setKind("news")} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-white"><Newspaper size={16} aria-hidden />Post news</button>
        </div>
      </section>
    );
  }

  return (
    <form className="surface space-y-4 p-4 sm:p-5" onSubmit={(e) => { e.preventDefault(); submit(); }} aria-label={kind === "deal" ? "Post a deal" : "Post news"}>
      <div className="flex items-center gap-2">
        <h2 className="mr-auto text-lg font-bold">{kind === "deal" ? "Post a deal" : "Post news"}</h2>
        <button type="button" onClick={reset} className="grid size-10 place-items-center rounded-full hover:bg-slate-100" aria-label="Close"><X size={18} aria-hidden /></button>
      </div>
      <div>
        <label htmlFor="pc-title" className={lab}>Headline</label>
        <input id="pc-title" className={box} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={90} placeholder={kind === "deal" ? "e.g. 10% off ridge and verge" : "e.g. Job done: full re-slate in Moffat"} />
      </div>
      <div>
        <label htmlFor="pc-body" className={lab}>More detail <span className="font-normal text-mute">(optional)</span></label>
        <textarea id="pc-body" className={`${box} min-h-24 py-2`} value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} rows={3} />
      </div>
      {kind === "news" && (
        <div>
          <label htmlFor="pc-link" className={lab}>Link <span className="font-normal text-mute">(optional, https://…)</span></label>
          <input id="pc-link" className={box} value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" maxLength={300} placeholder="https://" />
        </div>
      )}
      {kind === "deal" && (
        <>
          <fieldset>
            <legend className={lab}>Which products?</legend>
            {picked.length > 0 && (
              <ul className="mb-2 flex flex-wrap gap-1.5">
                {picked.map((p) => (
                  <li key={p.sku}><button type="button" onClick={() => setSkus(skus.filter((s) => s !== p.sku))} className="inline-flex min-h-9 items-center gap-1 rounded-full bg-amber-100 px-3 text-sm font-semibold text-amber-950" aria-label={`Remove ${p.name}`}>{p.name}<X size={14} aria-hidden /></button></li>
                ))}
              </ul>
            )}
            <input className={box} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your products, e.g. ridge" aria-label="Search your products" />
            {hits.length > 0 && (
              <ul className="mt-1 divide-y divide-edge overflow-hidden rounded-xl border border-edge">
                {hits.map((p) => <li key={p.sku}><button type="button" onClick={() => { setSkus([...skus, p.sku].slice(0, 12)); setQ(""); }} className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-sm hover:bg-brand-tint"><span>{p.name}</span><span className="shrink-0 text-xs text-mute">{showPrices ? `£${p.price.toFixed(2)} / ${p.unit}` : p.category}</span></button></li>)}
              </ul>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-mute">Or add a whole range:</span>
              {cats.map((c) => <button key={c} type="button" onClick={() => setSkus([...new Set([...skus, ...products.filter((p) => p.category === c).map((p) => p.sku)])].slice(0, 12))} className="inline-flex min-h-9 items-center rounded-full border border-edge px-2.5 font-semibold hover:border-brand">{c}</button>)}
            </div>
          </fieldset>
          <fieldset>
            <legend className={lab}>The deal</legend>
            <div className="flex flex-wrap gap-2">
              {([["percent", "% off"], ["price", "Deal price (one product)"], ["none", "No price cut (e.g. free delivery)"]] as const).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={offKind === k} onClick={() => setOffKind(k)} className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ${offKind === k ? "bg-brand text-white" : "border border-edge bg-card"}`}>{l}</button>
              ))}
            </div>
            {offKind !== "none" && (
              <div className="mt-2 flex items-center gap-2">
                <label htmlFor="pc-off" className="text-sm font-semibold">{offKind === "percent" ? "Percent off" : `Deal price per ${picked[0]?.unit ?? "unit"}, £ ex VAT`}</label>
                <input id="pc-off" className={`${box} w-28`} value={offValue} onChange={(e) => setOffValue(e.target.value)} inputMode="decimal" />
                {offKind === "price" && picked[0] && showPrices && <span className="text-xs text-mute">Usually £{picked[0].price.toFixed(2)}</span>}
              </div>
            )}
          </fieldset>
          <div>
            <label htmlFor="pc-ends" className={lab}>Last day of the deal</label>
            <input id="pc-ends" type="date" className={`${box} w-auto`} value={endsOn} min={iso(now)} max={iso(now + 90 * 86_400_000)} onChange={(e) => setEndsOn(e.target.value)} />
          </div>
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">
            Roofing companies order as normal. Anything on this deal that they order before the last day comes off their <b>monthly statement</b> as its own line, so they can see exactly what they saved. The roofers who buy from {who} get a notice.
          </p>
        </>
      )}
      {err && <p role="alert" className="rounded-lg bg-bad-tint px-3 py-2 text-sm font-medium text-bad">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className="inline-flex min-h-12 items-center rounded-full bg-brand px-6 font-semibold text-white disabled:opacity-60">{pending ? "Posting…" : kind === "deal" ? "Put the deal live" : "Post to the feed"}</button>
        <button type="button" onClick={reset} className="inline-flex min-h-12 items-center rounded-full border border-edge px-5 font-semibold">Cancel</button>
      </div>
    </form>
  );
}
