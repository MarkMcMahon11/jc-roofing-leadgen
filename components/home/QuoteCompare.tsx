"use client";
// Homeowner: the roofers' quotes side by side. Best on each measure is highlighted, nothing is pre-chosen — the homeowner
// taps "Choose this quote", confirms, and the chosen roofer is told; the others are told they weren't chosen.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, CalendarDays, Clock3, Phone, ShieldCheck } from "lucide-react";
import { chooseQuote } from "@/lib/biz/marketplace-actions";
import { shortDay as day, type QuoteCard } from "@/lib/biz/quotes";

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;

export function QuoteCompare({ token, cards, waiting, chosen }: { token: string; cards: QuoteCard[]; waiting: string[]; chosen: boolean }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const pick = (c: QuoteCard) => start(async () => {
    setErr("");
    const r = await chooseQuote(token, c.rooferId, c.quote.updatedAt ?? c.quote.at); // only the version they're looking at
    if (!r.ok) router.refresh();
    if (r.ok) { setConfirm(null); router.refresh(); } else setErr(r.error ?? "Something went wrong.");
  });
  return (
    <div>
      {!chosen && <p className="mb-3 text-sm text-mute">{cards.length ? `${cards.length} quote${cards.length === 1 ? "" : "s"} in.` : "No quotes yet."}{waiting.length ? ` Still waiting for ${waiting.join(" and ")}.` : cards.length > 1 ? " Compare them and choose the one that suits you." : ""}</p>}
      <ul className={`grid gap-3 ${cards.length > 1 ? "md:grid-cols-2 xl:grid-cols-3" : ""}`}>
        {cards.map((c) => {
          const won = c.outcome === "chosen", lost = c.outcome === "not_chosen";
          return (
            <li key={c.rooferId} className={`flex flex-col rounded-2xl border p-4 ${won ? "border-brand ring-2 ring-brand/40" : lost ? "border-edge opacity-60" : c.tags.length ? "border-brand/50" : "border-edge"}`}>
              <div className="flex items-center gap-2.5">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold text-white" style={{ background: c.color }}>{c.short.slice(0, 2).toUpperCase()}</span>
                <div className="min-w-0"><b className="block truncate">{c.name}</b><span className="inline-flex items-center gap-1 text-xs text-mute"><BadgeCheck size={13} aria-hidden className="text-good" />{c.jobsDone} jobs finished on RoofLink · {c.town}</span></div>
              </div>
              {c.tags.length > 0 && !chosen && <p className="mt-2 flex flex-wrap gap-1">{c.tags.map((t) => <span key={t} className="rounded-full bg-brand-tint px-2 py-0.5 text-xs font-bold text-brand">{t}</span>)}</p>}
              <p className="mt-3 text-3xl font-bold tracking-tight tabular">{gbp(c.quote.price)}<span className="ml-1 text-sm font-semibold text-mute">{c.quote.vatIncluded ? "inc VAT" : "no VAT"}</span></p>
              <ul className="mt-2 space-y-1 text-sm">
                <li className="flex items-center gap-2"><CalendarDays size={15} aria-hidden className="shrink-0 text-mute" />Can start {day(c.quote.startBy)}</li>
                <li className="flex items-center gap-2"><Clock3 size={15} aria-hidden className="shrink-0 text-mute" />{c.quote.days} working day{c.quote.days === 1 ? "" : "s"} on site</li>
                <li className="flex items-center gap-2"><ShieldCheck size={15} aria-hidden className="shrink-0 text-mute" />{c.quote.guaranteeYears ? `${c.quote.guaranteeYears}-year guarantee` : "No guarantee"}</li>
              </ul>
              <p className="mt-2 text-sm"><span className="font-semibold">Includes:</span> {c.quote.includes}</p>
              {c.quote.note && <p className="mt-1 text-sm text-mute">Note: {c.quote.note}</p>}
              <p className={`mt-2 text-xs ${c.live ? "text-mute" : "font-semibold text-bad"}`}>{c.live ? `Valid until ${day(c.quote.validUntil)}` : `Expired ${day(c.quote.validUntil)} — ask them for a fresh quote`}{c.quote.updatedAt ? " · updated" : ""}</p>
              <div className="mt-auto pt-3">
                {won ? <p className="inline-flex items-center gap-1.5 font-bold text-good">✓ You chose {c.short}{c.phone ? <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="ml-2 inline-flex min-h-10 items-center gap-1 text-brand"><Phone size={14} aria-hidden />Call</a> : null}</p>
                  : lost ? <p className="text-sm text-mute">Not chosen</p>
                  : chosen ? null
                  : confirm === c.rooferId ? (
                    <div className="rounded-xl bg-brand-tint/60 p-3 text-sm">
                      <p><b>Choose {c.short} for {gbp(c.quote.price)}?</b> They&apos;ll be told straight away and will confirm the start date. The other roofers will be told you&apos;ve chosen someone else.</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" disabled={pending} onClick={() => pick(c)} className="inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white disabled:opacity-60">{pending ? "Choosing…" : "Yes, choose this quote"}</button>
                        <button type="button" onClick={() => setConfirm(null)} className="inline-flex min-h-11 items-center px-2 font-semibold">Not yet</button>
                      </div>
                    </div>
                  ) : <button type="button" data-guide="Compare the quotes — price, start date, guarantee — and tap “Choose this quote” on the one you want" data-guide-p="3" disabled={!c.live} onClick={() => { setErr(""); setConfirm(c.rooferId); }} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border-2 border-brand px-4 font-semibold text-brand hover:bg-brand hover:text-white disabled:opacity-50">Choose this quote</button>}
              </div>
            </li>
          );
        })}
      </ul>
      {err && <p className="mt-2 text-sm font-semibold text-bad">{err}</p>}
    </div>
  );
}
