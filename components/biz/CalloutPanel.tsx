"use client";
// Emergency call-out steps on the roofer's job page: "We've arrived" → "Made safe" (what was done, more work needed?).
// The homeowner sees each step live and confirms, or reports it's still not right.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, MapPinned, ShieldCheck } from "lucide-react";
import { markArrived, markMadeSafe, resolveCalloutIssue } from "@/lib/biz/callout-actions";
import type { Job } from "@/lib/types";

const t = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }) : "");

export function CalloutPanel({ jobId, c, expected, phone, office }: { jobId: string; c: NonNullable<Job["callout"]> | undefined; expected?: string; phone?: string; office: boolean }) {
  const router = useRouter();
  const [form, setForm] = useState(false);
  const [note, setNote] = useState("");
  const [follow, setFollow] = useState<boolean | null>(null);
  const [byPhone, setByPhone] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) => start(async () => {
    setErr("");
    const r = await fn();
    if (r.ok) { window.dispatchEvent(new CustomEvent("rl-toast", { detail: done })); setForm(false); router.refresh(); } else setErr(r.error ?? "Something went wrong.");
  });
  const arrived = !!c?.arrivedAt, safe = !!c?.madeSafeAt && !c?.homeownerIssue;
  const step = (on: boolean, label: string, when?: string) => (
    <li className={`flex items-center gap-2 ${on ? "font-semibold" : "text-mute"}`}>{on ? <CheckCircle2 size={18} className="text-good" aria-hidden /> : <span className="size-[18px] rounded-full border-2 border-current opacity-50" aria-hidden />}{label}{when ? <span className="font-normal text-mute">· {when}</span> : null}</li>
  );
  return (
    <section className="rounded-2xl border-2 p-4" style={{ borderColor: c?.homeownerIssue ? "#dc2626" : safe ? "var(--color-brand)" : "#f87171" }} aria-label="Emergency call-out">
      <h2 className="flex items-center gap-2 text-lg font-bold"><AlertTriangle size={20} className="text-bad" aria-hidden />Emergency call-out</h2>
      <ol className="mt-2 space-y-1.5 text-sm">
        {step(true, "Accepted", expected ? `crew expected ${t(expected)}` : undefined)}
        {step(arrived, "Crew arrived", t(c?.arrivedAt))}
        {step(safe, "Made safe", t(c?.madeSafeAt))}
        {step(!!c?.homeownerOkAt, "Homeowner confirmed it's sorted", t(c?.homeownerOkAt))}
      </ol>
      {c?.homeownerIssue && (
        <p className="mt-3 rounded-xl p-3 text-sm font-semibold" style={{ background: "#fee2e2", color: "#7f1d1d" }}>⚠️ The homeowner says it&apos;s still not right ({t(c.homeownerIssue.at)}): “{c.homeownerIssue.text}” — {phone ? <a href={`tel:${phone.replace(/\s/g, "")}`} className="underline">Call them</a> : "Call them"}, go back, then mark it made safe again.</p>
      )}
      {c?.homeownerIssue && office && (byPhone === null
        ? <button type="button" onClick={() => setByPhone("")} className="mt-2 inline-flex min-h-10 items-center rounded-xl border border-edge px-3 text-sm font-semibold">Sorted it by phone — no visit needed</button>
        : <div className="mt-2 flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1 text-sm font-semibold">How was it sorted?<input value={byPhone} onChange={(e) => setByPhone(e.target.value)} maxLength={300} placeholder="e.g. It was condensation, not a leak — explained and they're happy" className="mt-1 min-h-11 w-full rounded-xl border border-edge bg-card px-3" /></label><button type="button" disabled={pending} onClick={() => run(() => resolveCalloutIssue(jobId, byPhone), "✓ Complaint closed — the homeowner can see how it was sorted.")} className="inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white disabled:opacity-60">Close it</button></div>)}
      {safe && c?.note && <p className="mt-3 text-sm"><b>What you did:</b> {c.note}{c.followUp ? <span className="block font-semibold text-warn">Permanent repair still needed — send the homeowner a quote.</span> : null}</p>}
      {!arrived && (
        <button type="button" data-guide="When you get to the house, tap “We've arrived” — the homeowner sees it straight away" data-guide-p="3" disabled={pending} onClick={() => run(() => markArrived(jobId), "✓ Arrived — the homeowner can see you're there.")} className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 text-base font-bold text-white disabled:opacity-60 sm:w-auto"><MapPinned size={18} aria-hidden />We&apos;ve arrived</button>
      )}
      {arrived && !safe && !form && (
        <button type="button" data-guide="When it's safe, tap “Made safe” and say what you did" data-guide-p="3" onClick={() => setForm(true)} className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-base font-bold text-white sm:w-auto"><ShieldCheck size={18} aria-hidden />{c?.homeownerIssue ? "Fixed — mark made safe again" : "Made safe"}</button>
      )}
      {form && (
        <div className="mt-3 space-y-3 rounded-xl border border-edge p-3">
          <label className="block text-sm font-semibold">What did you do? <span className="font-normal text-mute">(the homeowner sees this)</span>
            <textarea rows={3} maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Replaced 6 slipped slates over the bedroom and refixed the lead flashing — watertight now." className="mt-1 w-full rounded-xl border border-edge bg-card px-3 py-2 text-base" />
          </label>
          <fieldset className="text-sm">
            <legend className="font-semibold">Is more work needed?</legend>
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              {([[false, "No — it's fixed, job done"], [true, "Yes — temporary fix, we'll quote for the permanent repair"]] as const).map(([v, label]) => (
                <label key={String(v)} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 ${follow === v ? "border-brand bg-brand-tint" : "border-edge"}`}><input type="radio" name="follow" checked={follow === v} onChange={() => setFollow(v)} className="size-5" />{label}</label>
              ))}
            </div>
          </fieldset>
          <p className="text-xs text-mute">Tip: add “After” photos in Photos below — the homeowner sees them as proof.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending || follow === null} onClick={() => run(() => markMadeSafe(jobId, note, follow!), follow ? "✓ Made safe — now send the homeowner a quote for the permanent repair." : "✓ Made safe and finished — the homeowner has been told.")} className="inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white disabled:opacity-60">{pending ? "Saving…" : "Send to the homeowner"}</button>
            <button type="button" onClick={() => setForm(false)} className="inline-flex min-h-11 items-center px-2 font-semibold text-mute">Back</button>
          </div>
        </div>
      )}
      {err && <p className="mt-2 text-sm font-semibold text-bad">{err}</p>}
    </section>
  );
}
