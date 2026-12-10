import { seesMoney } from "@/lib/biz/common";
import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { offersFor, rankOffers } from "@/lib/views";
import { milesLabel } from "@/lib/geo";
import { clock, gbp, num, units } from "@/lib/format";
import { Badge, Card, Empty, btnPrimary, btnGhost } from "@/components/ui";
import { TrustButton } from "@/components/TrustButton";

const norm = (s: string) => s.toLowerCase().replace(/[×]/g, "x").replace(/[^a-z0-9 ]/g, " ");

export default async function Find({ searchParams }: { searchParams: Promise<{ q?: string | string[]; qty?: string | string[] }> }) {
  const { db, org, user } = await requireMe("roofer");
  const cash = seesMoney(user.role); // prices are for the owner only
  const sp = await searchParams;
  const first = (v: string | string[] | undefined) => String(Array.isArray(v) ? v[0] ?? "" : v ?? "");
  const q = first(sp.q).trim().slice(0, 80);
  const need = Math.min(1_000_000, Math.max(0, Math.floor(Number(first(sp.qty)) || 0)));
  const offers = offersFor(db, org, clock());
  const products = db.products.filter((p) => p.active);
  const terms = norm(q).split(/\s+/).filter(Boolean);
  const skus = terms.length ? [...new Set(products.filter((p) => terms.every((t) => norm(`${p.sku} ${p.name} ${p.category}`).includes(t))).map((p) => p.sku))] : [];
  const canEdit = user.role === "owner" || user.role === "office";
  const suppliers = db.orgs.filter((o) => o.kind === "supplier");

  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Find materials</h1>
      <p className="mb-4 text-sm text-mute">Type what you need and how many. Every supplier is checked: {cash ? "price, " : ""}how many they have left{cash ? "," : " and"} how far they are from {org.town}{cash ? ", and what your amount would cost" : ""}. Your trusted suppliers come first when they have it in stock.</p>
      <form className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_auto]">
        <input name="q" defaultValue={q} placeholder="e.g. Spanish slate, lead code 4, SL-SP-5025, batten" aria-label="Material" className="min-h-11 rounded-lg border border-slate-400 bg-white px-3 text-base" />
        <input name="qty" defaultValue={need || ""} inputMode="numeric" placeholder="How many?" aria-label="How many you need" className="min-h-11 rounded-lg border border-slate-400 bg-white px-3 text-base" />
        <button className={btnPrimary}>Search</button>
      </form>

      <Card title="Your suppliers" className="mb-5">
        <ul className="flex flex-wrap gap-2">
          {suppliers.map((s) => {
            const t = !!org.trusted?.includes(s.id);
            return (
              <li key={s.id} className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 py-1 text-sm ${t ? "border-amber-300 bg-amber-50" : "border-edge"}`}>
                <span className="size-2.5 rounded-full" style={{ background: s.color }} />
                <span className="font-medium">{s.short}</span>
                <span className="text-xs text-mute">{s.town}</span>
                <TrustButton supplierId={s.id} trusted={t} canEdit={canEdit} name={s.name} />
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-mute">★ Trusted = you have an account there. New orders open on your trusted supplier; if they can&apos;t supply something, the nearest supplier that has it in stock is recommended.</p>
      </Card>

      {!q ? (
        <Card><div className="flex flex-wrap gap-2">{["Spanish slate", "Lead code 4", "Batten 25x50", "Breathable membrane", "Copper nails", "Gutter 112", "GRP resin", "Ridge tile"].map((x) => <Link key={x} href={`/r/find?q=${encodeURIComponent(x)}`} className={btnGhost}>{x}</Link>)}</div></Card>
      ) : skus.length === 0 ? (
        <Card><Empty>No supplier on the system lists “{q}”. Try a shorter word or the item code.</Empty></Card>
      ) : (
        <div className="space-y-5">
          {skus.map((sku) => {
            const p = products.find((x) => x.sku === sku)!;
            const list = rankOffers(offers.get(sku) ?? [], need);
            const inStock = list.filter((o) => o.left >= Math.max(1, need));
            const best = inStock[0];
            const nearest = [...inStock].sort((a, b) => (a.miles ?? 999) - (b.miles ?? 999))[0];
            const cheapest = [...inStock].sort((a, b) => a.price - b.price)[0];
            const trustedShort = list.find((o) => o.trusted && o.left < Math.max(1, need));
            // Nobody has the whole amount: split across the nearest suppliers that have some.
            let split: { name: string; qty: number }[] = [];
            if (need && !inStock.length) {
              let left = need;
              for (const o of [...list].sort((a, b) => (a.miles ?? 999) - (b.miles ?? 999))) {
                if (left <= 0 || o.left <= 0) continue;
                const take = Math.min(left, o.left);
                split.push({ name: o.short, qty: take });
                left -= take;
              }
              if (left > 0) split = [...split, { name: "still short", qty: left }];
            }
            return (
              <Card key={sku} title={<span className="flex flex-wrap items-center gap-2"><span className="whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs font-semibold text-white">{sku}</span>{p.name}</span>}>
                {best && (
                  <p className="mb-3 rounded-lg bg-good-tint p-2.5 text-sm text-good">
                    <b>Recommended: {best.name}</b> — {best.trusted ? "your trusted supplier, " : ""}{best.miles === null ? "" : best.miles <= 1 ? "in your town" : `${best.miles} mi away`}{cash ? `, ${gbp(best.price)} per ${best.unit}${need ? `, ${num(need)} = ${gbp(best.price * need)}` : ""}` : ""}.
                    {trustedShort && !best.trusted && <> Your trusted supplier {trustedShort.short} {trustedShort.left > 0 ? `only has ${num(trustedShort.left)}` : "is out"}.</>}
                  </p>
                )}
                {split.length > 0 && <p className="mb-3 rounded-lg bg-warn-tint p-2.5 text-sm text-warn">No single supplier has {num(need)} in stock. Split it: {split.map((x) => `${num(x.qty)} from ${x.name}`).join(" + ")}.</p>}
                <ul className="-mx-4 divide-y divide-edge">
                  {list.map((o) => {
                    const enough = o.left >= Math.max(1, need);
                    return (
                      <li key={o.supplierId} className={`flex flex-wrap items-center gap-3 px-4 py-3 ${o === best ? "bg-good-tint/40" : ""}`}>
                        <span className="size-3 shrink-0 rounded-full" style={{ background: o.color }} />
                        <div className="min-w-0 flex-1 basis-48">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                            {o.name}
                            {o.trusted && <Badge tone="amber">★ Trusted</Badge>}
                            {o === nearest && <Badge tone="teal">Nearest with stock</Badge>}
                            {cash && o === cheapest && <Badge tone="green">Cheapest in stock</Badge>}
                          </div>
                          <div className="text-sm text-mute">{o.town} · {milesLabel(o.miles)}{cash ? ` · ${gbp(o.price)} per ${o.unit}` : ""}</div>
                        </div>
                        <div className="ml-auto shrink-0 text-right text-sm">
                          <div className={`font-semibold ${o.left <= 0 ? "text-bad" : !enough ? "text-warn" : "text-good"}`}>{o.left <= 0 ? "Out of stock" : `${units(o.left, o.unit)} left`}</div>
                          {need > 0 && <div className="tabular">{enough ? (cash ? `${num(need)} = ${gbp(o.price * need)}` : `has all ${num(need)}`) : `has ${num(o.left)} of ${num(need)}`}</div>}
                          {o.left <= 0 && o.onOrder > 0 && <div className="text-xs text-blue-800">{num(o.onOrder)} {o.nextIn?.onRoad ? `on the lorry from ${o.nextIn.vendor} now` : `ordered from ${o.nextIn?.vendor ?? "the manufacturer"}`}{o.nextIn?.eta ? `, due ${o.nextIn.eta.slice(8, 10)}/${o.nextIn.eta.slice(5, 7)}` : ""}</div>}
                        </div>
                        {o.left > 0 ? <Link href={`/r/orders/new?supplier=${o.supplierId}&sku=${encodeURIComponent(sku)}&qty=${enough ? need || 1 : o.left}`} className={o === best ? btnPrimary : btnGhost}>Order</Link> : <span className="w-[4.5rem]" />}
                      </li>
                    );
                  })}
                </ul>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
