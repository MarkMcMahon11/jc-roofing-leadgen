"use client";
// Roofing company controls on the network feed: shortlist, the private stage + note, and "we looked" (counted once).
import { useEffect, useRef, useState } from "react";
import { Star } from "lucide-react";
import { setPick, viewedApplicant } from "@/lib/biz/recruit-actions";
import { STAGES, type Stage } from "@/lib/biz/recruit-labels";
import { useSave } from "@/components/biz/safety/useSave";

export function ShortlistButton({ id, on }: { id: string; on: boolean }) {
  const { pending, err, run } = useSave();
  return (
    <>
      <button type="button" disabled={pending} aria-pressed={on} onClick={() => run(() => setPick(id, on ? "" : "shortlist"))}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition disabled:opacity-60 ${on ? "border-amber-300 bg-amber-50 text-amber-900" : "border-edge bg-card hover:border-brand"}`}>
        <Star size={16} aria-hidden fill={on ? "currentColor" : "none"} />{on ? "Shortlisted" : "Shortlist"}
      </button>
      {err && <span role="alert" className="w-full text-xs text-bad">{err}</span>}
    </>
  );
}

const ORDER: Stage[] = ["shortlist", "contacted", "interview", "hired", "not_now"];

export function StagePicker({ id, stage, note, first }: { id: string; stage?: Stage; note?: string; first: string }) {
  const { pending, err, run } = useSave();
  const [text, setText] = useState(note ?? "");
  const [hireCheck, setHireCheck] = useState(false);
  const choose = (s: Stage) => {
    if (s === "hired" && stage !== "hired" && !hireCheck) { setHireCheck(true); return; }
    setHireCheck(false);
    run(() => setPick(id, s === stage ? "" : s, text));
  };
  return (
    <div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Where they are with you">
        {ORDER.map((s) => (
          <button key={s} type="button" disabled={pending} aria-pressed={stage === s} onClick={() => choose(s)}
            className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition disabled:opacity-60 ${stage === s ? (s === "not_now" ? "bg-slate-600 text-white" : s === "hired" ? "bg-[color:var(--color-good)] text-white" : "bg-brand text-white") : "border border-edge bg-card hover:border-brand"}`}>
            {STAGES[s]}
          </button>
        ))}
      </div>
      {hireCheck && (
        <div className="mt-3 rounded-2xl bg-good-tint p-3 text-sm">
          <p className="font-semibold text-good">Taking {first} on? This takes their application off the feed, texts them, and tells the other companies talking to them.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={() => choose("hired")} className="inline-flex min-h-11 items-center rounded-full bg-[color:var(--color-good)] px-5 font-semibold text-white disabled:opacity-60">Yes, we&apos;ve hired {first}</button>
            <button type="button" onClick={() => setHireCheck(false)} className="inline-flex min-h-11 items-center rounded-full border border-edge px-4 font-semibold">Not yet</button>
          </div>
        </div>
      )}
      <form className="mt-3" onSubmit={(e) => { e.preventDefault(); run(() => setPick(id, stage ?? "shortlist", text)); }}>
        <label htmlFor="pick-note" className="block text-sm font-semibold">Private note <span className="font-normal text-mute">(only your company sees this)</span></label>
        <div className="mt-1 flex flex-wrap gap-2">
          <input id="pick-note" value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="e.g. Good on the phone. Trial day Monday." className="min-h-11 min-w-0 flex-1 rounded-xl border border-edge bg-card px-3 text-base" />
          <button type="submit" disabled={pending || text === (note ?? "")} className="inline-flex min-h-11 items-center rounded-full border border-edge px-4 text-sm font-semibold disabled:opacity-50">Save note</button>
        </div>
      </form>
      {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
    </div>
  );
}

/** Counts this company as having looked (once). Rendered only when it hasn't yet, so it never writes twice. */
export function ViewedPing({ id }: { id: string }) {
  const done = useRef(false);
  useEffect(() => { if (!done.current) { done.current = true; void viewedApplicant(id); } }, [id]);
  return null;
}
