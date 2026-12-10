"use client";
// Homeowner picks the materials for their roof, one choice per group (or leaves it to the roofer).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Factory, MapPin, PackageCheck, PackageX } from "lucide-react";
import type { ChoiceOption } from "@/lib/biz/homechoices";
import { saveMaterialChoices } from "@/lib/biz/marketplace-actions";

type Group = { id: string; label: string; help: string; options: ChoiceOption[] };

export function MaterialChooser({ token, groups, initial }: { token: string; groups: Group[]; initial: Record<string, string> }) {
  const router = useRouter();
  const [pick, setPick] = useState<Record<string, string>>(initial);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    setErr("");
    const r = await saveMaterialChoices(token, Object.entries(pick).filter(([, sku]) => sku).map(([group, sku]) => ({ group, sku })));
    if (r.ok) router.push(`/find/r/${token}?saved=1`); else setErr(r.error);
  });
  return (
    <div className="space-y-5">
      {groups.map((g, gi) => (
        <section key={g.id} className="surface rise p-4 sm:p-5" style={{ "--i": gi } as React.CSSProperties}>
          <h2 className="text-lg font-bold tracking-tight">{g.label}</h2>
          <p className="text-sm text-mute">{g.help}</p>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label={g.label}>
            <button type="button" role="radio" aria-checked={!pick[g.id]} onClick={() => setPick({ ...pick, [g.id]: "" })}
              className={`lift min-h-16 rounded-2xl border p-3 text-left ${!pick[g.id] ? "border-brand bg-brand-tint/60 ring-2 ring-brand/30" : "border-edge bg-card"}`}>
              <b className="flex items-center gap-2">{!pick[g.id] && <Check size={16} aria-hidden className="text-brand" />}Let my roofer decide</b>
              <span className="text-sm text-mute">They&apos;ll use what suits the job best.</span>
            </button>
            {g.options.map((o) => {
              const on = pick[g.id] === o.sku;
              return (
                <button key={o.sku} type="button" role="radio" aria-checked={on} onClick={() => setPick({ ...pick, [g.id]: o.sku })}
                  className={`lift rounded-2xl border p-3 text-left ${on ? "border-brand bg-brand-tint/60 ring-2 ring-brand/30" : "border-edge bg-card"}`}>
                  <span className="flex flex-wrap items-center gap-2">
                    {on && <Check size={16} aria-hidden className="text-brand" />}<b className="min-w-0">{o.name}</b>
                    {o.usual && <span className="rounded-full bg-brand-tint px-2 py-0.5 text-xs font-bold text-brand">Roofers&apos; usual</span>}
                  </span>
                  <span className="mt-1 block text-sm"><b aria-label={["", "Budget", "Mid-range", "Premium"][o.priceBand]} className="tracking-wider">{"£".repeat(o.priceBand)}<span className="opacity-30">{"£".repeat(3 - o.priceBand)}</span></b> <span className="text-mute">{["", "budget", "mid-range", "premium"][o.priceBand]} — your roofer quotes the final price</span></span>
                  <span className="mt-1.5 flex items-start gap-1.5 text-xs text-mute"><Factory size={14} aria-hidden className="mt-px shrink-0" /><span>{o.maker} · {o.origin}</span></span>
                  <span className={`mt-1 flex items-start gap-1.5 text-xs font-semibold ${o.inStockAt ? "text-good" : "text-warn"}`}>
                    {o.inStockAt ? <PackageCheck size={14} aria-hidden className="mt-px shrink-0" /> : <PackageX size={14} aria-hidden className="mt-px shrink-0" />}
                    {o.inStockAt ? <span>In stock at {o.inStockAt} local supplier{o.inStockAt === 1 ? "" : "s"}{o.nearest ? <> · nearest {o.nearest.name}, {o.nearest.town}{o.nearest.miles != null ? ` (${Math.round(o.nearest.miles)} mi)` : ""}</> : null}</span> : <span>Out of stock locally — ordered in from the manufacturer</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <div className="surface rise flex flex-col items-stretch gap-3 p-4 sm:flex-row sm:items-center">
        <p className="min-w-0 flex-1 text-sm text-mute"><MapPin size={14} aria-hidden className="mr-1 inline" />Your roofer checks the amounts, approves and orders from the nearest supplier that has them in stock. If one supplier runs short, the rest comes from another — all delivered to your property.</p>
        <button type="button" disabled={pending} onClick={save} className="inline-flex min-h-12 items-center rounded-xl bg-brand px-5 font-bold text-white disabled:opacity-60">{pending ? "Saving…" : "Save my choices"}</button>
        {err && <p className="basis-full text-sm font-semibold text-bad">{err}</p>}
      </div>
    </div>
  );
}
