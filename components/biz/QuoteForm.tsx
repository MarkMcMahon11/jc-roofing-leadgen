"use client";
// Roofer: send (or update) a quote on a homeowner's quote request. The homeowner compares it with up to two others.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { sendQuote } from "@/lib/biz/marketplace-actions";
import type { Quote } from "@/lib/types";

const field = "min-h-11 w-full rounded-xl border border-edge bg-card px-3 text-base";
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function QuoteForm({ requestId, existing, earliest, onDone }: { requestId: string; existing?: Quote; earliest: string; onDone?: () => void }) {
  const router = useRouter();
  const [v, setV] = useState({
    price: existing ? String(existing.price) : "",
    vatIncluded: existing?.vatIncluded ?? true,
    includes: existing?.includes ?? "",
    startBy: existing?.startBy ?? earliest,
    days: String(existing?.days ?? 2),
    guaranteeYears: String(existing?.guaranteeYears ?? 10),
    validDays: "30",
    note: existing?.note ?? "",
  });
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const set = (k: keyof typeof v, x: string | boolean) => setV((o) => ({ ...o, [k]: x }));
  const submit = () => start(async () => {
    setErr("");
    const r = await sendQuote(requestId, { price: Number(v.price), vatIncluded: v.vatIncluded, includes: v.includes, startBy: v.startBy, days: Number(v.days), guaranteeYears: Number(v.guaranteeYears), validDays: Number(v.validDays), note: v.note });
    if (r.ok) {
      window.dispatchEvent(new CustomEvent("rl-toast", { detail: existing ? "✓ Quote updated — the homeowner sees the new version." : "✓ Quote sent — the homeowner can compare and choose. It's in Jobs as a quote." }));
      onDone?.();
      router.refresh();
    } else setErr(r.error ?? "Something went wrong.");
  });
  return (
    <div className="space-y-3 rounded-2xl border border-edge bg-card/60 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">Price to the homeowner (£)
          <input inputMode="decimal" value={v.price} onChange={(e) => set("price", e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 4850" className={`${field} mt-1 tabular`} />
          <span className="mt-1 flex min-h-10 items-center gap-2 font-normal"><input type="checkbox" checked={v.vatIncluded} onChange={(e) => set("vatIncluded", e.target.checked)} className="size-5" />Price includes VAT</span>
        </label>
        <label className="text-sm font-semibold">Earliest start
          <input type="date" value={v.startBy} min={earliest} max={addDays(earliest, 180)} onChange={(e) => set("startBy", e.target.value)} className={`${field} mt-1`} />
        </label>
        <label className="text-sm font-semibold">Days on site
          <input type="number" min={1} max={60} value={v.days} onChange={(e) => set("days", e.target.value)} className={`${field} mt-1`} />
        </label>
        <label className="text-sm font-semibold">Guarantee (years)
          <input type="number" min={0} max={30} value={v.guaranteeYears} onChange={(e) => set("guaranteeYears", e.target.value)} className={`${field} mt-1`} />
        </label>
      </div>
      <label className="block text-sm font-semibold">What the price includes
        <textarea rows={3} maxLength={800} value={v.includes} onChange={(e) => set("includes", e.target.value)} placeholder="e.g. Strip and re-slate front elevation with Spanish slate, new breathable membrane and battens, lead flashings, scaffold, skip and clear-up." className={`${field} mt-1 py-2`} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">Quote valid for
          <select value={v.validDays} onChange={(e) => set("validDays", e.target.value)} className={`${field} mt-1`}>{[14, 30, 60, 90].map((d) => <option key={d} value={d}>{d} days</option>)}</select>
        </label>
        <label className="text-sm font-semibold">Note to the homeowner <span className="font-normal text-mute">(optional)</span>
          <input maxLength={400} value={v.note} onChange={(e) => set("note", e.target.value)} placeholder="e.g. Price assumes no rotten sarking" className={`${field} mt-1`} />
        </label>
      </div>
      {err && <p className="text-sm font-semibold text-bad">{err}</p>}
      <button type="button" disabled={pending} onClick={submit} className="inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white disabled:opacity-60">{pending ? "Sending…" : existing ? "Update quote" : "Send quote"}</button>
    </div>
  );
}
