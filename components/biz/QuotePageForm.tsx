"use client";
// Roofer (owner/office): the instant-quote page's switch, prices, areas and waiting times.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveQuotePage } from "@/lib/biz/quotepage-actions";
import { PRICE_FIELDS } from "@/lib/quotepage";
import type { QuotePage } from "@/lib/types";
import { btnPrimary, input, label } from "@/components/ui";

const num = "min-h-10 w-28 rounded-lg border border-slate-400 bg-white px-3 text-base tabular-nums focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";

export function QuotePageForm({ page }: { page: QuotePage }) {
  const router = useRouter();
  const [on, setOn] = useState(page.on);
  const [paused, setPaused] = useState(!!page.paused);
  const [areas, setAreas] = useState(page.areas.join(", "));
  const [weeksBacklog, setWeeksBacklog] = useState(String(page.weeksBacklog));
  const [quickJobWeeks, setQuickJobWeeks] = useState(String(page.quickJobWeeks));
  const [minJobValue, setMinJobValue] = useState(String(page.minJobValue));
  const [prices, setPrices] = useState<Record<string, string>>(Object.fromEntries(Object.entries(page.prices).map(([k, v]) => [k, String(v)])));
  const [rates, setRates] = useState<Record<string, string>>(Object.fromEntries(page.materials.map((m) => [m.id, String(m.ratePerM2)])));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const n = (v: string) => (v.trim() === "" ? NaN : Number(v));

  const save = () => start(async () => {
    setMsg(null);
    const r = await saveQuotePage({
      on, paused, areas: areas.split(/[\s,]+/).filter(Boolean), weeksBacklog: n(weeksBacklog), quickJobWeeks: n(quickJobWeeks), minJobValue: n(minJobValue),
      prices: Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, n(v)])), rates: Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, n(v)])),
    });
    setMsg(r.ok ? { ok: true, text: "Saved. Your quote page uses these straight away." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  });
  const money = (id: string, v: string, set: (v: string) => void, unit = "") => (
    <span className="inline-flex items-center gap-1.5"><span aria-hidden className="text-mute">£</span><input id={id} inputMode="numeric" className={num} value={v} onChange={(e) => set(e.target.value.replace(/[^\d]/g, ""))} />{unit && <span className="text-sm text-mute">{unit}</span>}</span>
  );

  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-6">
      <fieldset className="space-y-3">
        <legend className="mb-1 font-semibold">Your page</legend>
        <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-5 accent-[var(--color-brand)]" checked={on} onChange={(e) => setOn(e.target.checked)} />
          <span><b>Page is live</b><span className="block text-sm text-mute">Customers can get a price and book a free inspection. Switch off to show your phone number instead.</span></span></label>
        <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-5 accent-[var(--color-brand)]" checked={paused} onChange={(e) => setPaused(e.target.checked)} />
          <span><b>Fully booked: waiting list only</b><span className="block text-sm text-mute">Customers still get a price, but join your waiting list instead of booking an inspection.</span></span></label>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-1 font-semibold">Where and when</legend>
        <div className="sm:col-span-2">
          <label htmlFor="qp-areas" className={label}>Postcode areas you cover</label>
          <input id="qp-areas" className={`${input} max-w-xs uppercase`} value={areas} onChange={(e) => setAreas(e.target.value)} placeholder="DG, CA" />
          <p className="mt-1 text-xs text-mute">The letters at the start of the postcode, e.g. DG. Customers outside these get a polite message and a link to other verified roofers. Nothing is saved for them.</p>
        </div>
        <div>
          <label htmlFor="qp-wb" className={label}>Weeks booked ahead: big jobs</label>
          <span className="inline-flex items-center gap-1.5"><input id="qp-wb" inputMode="numeric" className={num} value={weeksBacklog} onChange={(e) => setWeeksBacklog(e.target.value.replace(/\D/g, ""))} /><span className="text-sm text-mute">weeks · new roofs, flat roofs, solar</span></span>
        </div>
        <div>
          <label htmlFor="qp-wq" className={label}>Weeks booked ahead: small jobs</label>
          <span className="inline-flex items-center gap-1.5"><input id="qp-wq" inputMode="numeric" className={num} value={quickJobWeeks} onChange={(e) => setQuickJobWeeks(e.target.value.replace(/\D/g, ""))} /><span className="text-sm text-mute">weeks · repairs, gutters, chimneys</span></span>
        </div>
        <p className="text-xs text-mute sm:col-span-2">Customers see the month of their earliest start: whichever is later of these weeks or your crew&apos;s first free day in Schedule.</p>
      </fieldset>

      <fieldset>
        <legend className="mb-1 font-semibold">New roofs: price per m² of roof</legend>
        <p className="mb-3 text-sm text-mute">The roof is measured from the air when the Google key is set up, otherwise a typical size for the house type is used. Old (pre-1919), tenement and listed buildings are priced a little higher automatically.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {page.materials.map((m) => (
            <div key={m.id}><label htmlFor={`qp-m-${m.id}`} className={label}>{m.label}</label>{money(`qp-m-${m.id}`, rates[m.id] ?? "", (v) => setRates((r) => ({ ...r, [m.id]: v })), "/m²")}</div>
          ))}
          <div><label htmlFor="qp-min" className={label}>Smallest new-roof job</label>{money("qp-min", minJobValue, setMinJobValue)}</div>
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-3 font-semibold">Other jobs</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {PRICE_FIELDS.map((f) => (
            <div key={f.key}><label htmlFor={`qp-${f.key}`} className={label}>{f.label}</label>{money(`qp-${f.key}`, prices[f.key] ?? "", (v) => setPrices((p) => ({ ...p, [f.key]: v })), f.unit)}</div>
          ))}
        </div>
      </fieldset>

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t border-edge bg-[var(--color-page)]/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0">
        <button type="submit" disabled={pending} className={btnPrimary}>{pending ? "Saving…" : "Save"}</button>
        {msg && <p role="status" className={`text-sm font-semibold ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</p>}
      </div>
    </form>
  );
}
