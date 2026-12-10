"use client";
// Ask Foreman: type a question (or tap a suggestion), get an answer from your own live figures.
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { askForeman } from "@/lib/biz/foreman-actions";
import type { ForemanAnswer } from "@/lib/biz/foreman";

type Turn = { id: number; me?: string; answer?: ForemanAnswer; error?: string };

/** **bold** → <b>, everything else as plain text (never HTML). */
function Rich({ text }: { text: string }) {
  return <>{text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") && part.endsWith("**") ? <b key={i} className="font-semibold">{part.slice(2, -2)}</b> : <span key={i}>{part}</span>))}</>;
}

/** One series, one colour: thin bars from a baseline, the tallest labelled, any bar's value on hover or focus. */
function Bars({ bars, label }: { bars: NonNullable<ForemanAnswer["bars"]>; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...bars.map((b) => b.value), 0);
  const top = bars.findIndex((b) => b.value === max);
  const shown = hover ?? top;
  return (
    <figure className="mt-3">
      <div role="img" aria-label={`${label}: ${bars.map((b) => `${b.label} ${b.display}`).join(", ")}`} className="flex h-32 items-end gap-[2px] border-b border-edge" onMouseLeave={() => setHover(null)}>
        {bars.map((b, i) => (
          <button key={i} type="button" tabIndex={0} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} aria-label={`${b.label}: ${b.display}`}
            className="group relative flex h-full min-w-0 flex-1 cursor-default items-end justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-brand)]">
            <span className="block w-full max-w-9 rounded-t-[4px] bg-[color:var(--color-brand)] transition-opacity" style={{ height: `${max ? Math.max(2, (b.value / max) * 100) : 2}%`, opacity: shown === i ? 1 : 0.55 }} />
            {shown === i && <span className="pointer-events-none absolute bottom-full mb-1 whitespace-nowrap rounded-md bg-card px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-ink shadow ring-1 ring-edge">{b.display}</span>}
          </button>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px]" aria-hidden>
        {bars.map((b, i) => <span key={i} className="min-w-0 flex-1 truncate text-center text-[11px] text-mute">{b.label}</span>)}
      </div>
      <table className="sr-only"><caption>{label}</caption><tbody>{bars.map((b, i) => <tr key={i}><th scope="row">{b.label}</th><td>{b.display}</td></tr>)}</tbody></table>
    </figure>
  );
}

function AnswerCard({ a }: { a: ForemanAnswer }) {
  return (
    <div className="max-w-[min(100%,34rem)] self-start rounded-2xl rounded-bl-md border border-edge bg-card px-4 py-3 text-[15px] shadow-sm">
      <p className="leading-relaxed"><Rich text={a.text} /></p>
      {a.figure && (
        <div className="mt-3 rounded-xl bg-brand-tint px-3 py-2">
          <div className="text-xs font-medium text-mute">{a.figure.label}</div>
          <div className="text-2xl font-bold tabular-nums">{a.figure.value}</div>
          {a.figure.note && <div className="text-xs text-mute">{a.figure.note}</div>}
        </div>
      )}
      {a.bars && a.bars.length > 1 && <Bars bars={a.bars} label={a.figure?.label ?? "Breakdown"} />}
      {a.links && a.links.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {a.links.map((l) => <Link key={l.href + l.label} href={l.href} className="inline-flex min-h-10 items-center rounded-full border border-edge px-3 text-sm font-semibold text-brand hover:bg-brand-tint">{l.label} →</Link>)}
        </div>
      )}
      <p className="mt-2 text-[11px] text-mute">{a.source === "ai" ? "Answered by Claude AI from your figures" : "From your live figures"}</p>
    </div>
  );
}

export function ForemanChat({ suggestions, company, aiOn }: { suggestions: string[]; company: string; aiOn: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const [pending, start] = useTransition();
  const next = useRef(1);
  const box = useRef<HTMLDivElement>(null);
  // Keep the newest answer in view by scrolling the conversation only (never the page)
  useEffect(() => { const el = box.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }); }, [turns, pending]);

  const ask = (question: string) => {
    const text = question.trim();
    if (!text || pending) return;
    const id = next.current++;
    setTurns((t) => [...t, { id, me: text }]);
    setQ("");
    start(async () => {
      const r = await askForeman(text);
      setTurns((t) => [...t, { id: next.current++, ...(r.ok ? { answer: r.answer } : { error: r.error }) }]);
    });
  };

  return (
    <section className="surface flex h-[min(74dvh,46rem)] min-h-[26rem] flex-col overflow-hidden" aria-label="Ask Foreman">
      <header className="flex items-center gap-3 border-b border-edge/70 px-4 py-3">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-[color:var(--color-brand)] text-lg text-white shadow-sm">🦺</span>
        <span className="min-w-0 flex-1">
          <b className="block">Foreman</b>
          <span className="block text-xs text-mute">Answers about {company} from your live figures{aiOn ? ", and anything else with Claude AI" : ""}</span>
        </span>
        {turns.length > 0 && <button type="button" onClick={() => setTurns([])} className="inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-medium text-mute hover:text-ink">Clear</button>}
      </header>
      <div ref={box} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {!turns.length && <p className="self-start rounded-2xl rounded-bl-md border border-edge bg-card px-4 py-3 text-[15px] shadow-sm">Ask me anything about {company}: what needs you, orders, deliveries and more. Tap a question below to start.</p>}
        {turns.map((t) => t.me ? (
          <p key={t.id} className="max-w-[85%] self-end rounded-2xl rounded-br-md bg-[color:var(--color-brand)] px-4 py-2.5 text-[15px] text-white">{t.me}</p>
        ) : t.answer ? <AnswerCard key={t.id} a={t.answer} /> : (
          <p key={t.id} role="alert" className="self-start rounded-2xl rounded-bl-md bg-bad-tint px-4 py-2.5 text-[15px] text-bad">{t.error}</p>
        ))}
        {pending && <p className="self-start rounded-2xl rounded-bl-md border border-edge bg-card px-4 py-2.5 text-sm text-mute">Foreman is checking your figures…</p>}
      </div>
      <div className="border-t border-edge/70 px-4 pb-4 pt-3">
        <div className="-mx-1 mb-2 flex gap-2 overflow-x-auto px-1 pb-1">
          {suggestions.map((s) => <button key={s} type="button" disabled={pending} onClick={() => ask(s)} className="inline-flex min-h-10 shrink-0 items-center rounded-full border border-edge px-3 text-sm font-medium hover:border-[color:var(--color-brand)] disabled:opacity-60">{s}</button>)}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
          <label htmlFor="foreman-q" className="sr-only">Ask Foreman a question</label>
          <input id="foreman-q" value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} autoComplete="off" placeholder="Ask about orders, stock, jobs, money…"
            className="min-h-11 min-w-0 flex-1 rounded-full border border-edge px-4 text-base focus:border-brand focus:outline-none" />
          <button type="submit" disabled={pending || !q.trim()} className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 font-semibold text-white disabled:opacity-60">Ask</button>
        </form>
      </div>
    </section>
  );
}
