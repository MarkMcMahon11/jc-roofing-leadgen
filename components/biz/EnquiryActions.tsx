"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { acceptRequest, declineRequest } from "@/lib/biz/marketplace-actions";
import { QuoteForm } from "./QuoteForm";

const field = "min-h-11 rounded-xl border border-edge bg-card px-3 text-base";

/**
 * Emergency: take it (crew arrival time) or decline. Quote request: send a quote straight away, book a survey first and
 * quote after, or decline — the homeowner compares the quotes and chooses.
 */
export function EnquiryActions({ id, emergency, suggest, earliest, crew = [], canQuote = false }: { id: string; emergency: boolean; suggest: string; earliest: string; canQuote?: boolean; crew?: { id: string; name: string; trade: string; lead: boolean; busy: boolean }[] }) {
  const router = useRouter();
  const [mode, setMode] = useState<"" | "accept" | "decline" | "quote">("");
  const [at, setAt] = useState(suggest);
  const [reason, setReason] = useState("Fully booked");
  const [team, setTeam] = useState<string[]>([]); // the owner picks; the squad leader is only highlighted
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const go = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) => start(async () => {
    setErr("");
    const r = await fn();
    if (r.ok) { window.dispatchEvent(new CustomEvent("rl-toast", { detail: done })); router.refresh(); } else setErr(r.error ?? "Something went wrong.");
  });
  if (!mode) return (
    <div className="flex flex-wrap gap-2" data-guide={emergency ? "Emergency waiting — take it and send a crew, or say you can't" : canQuote ? "Answer this enquiry — send a quote, book a survey first, or say you can't" : "Answer this enquiry — book a survey, or say you can't (the owner sends prices)"} data-guide-p="3">
      {!emergency && canQuote && <button type="button" onClick={() => setMode("quote")} className="inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white">Send a quote</button>}
      <button type="button" onClick={() => setMode("accept")} className={`inline-flex min-h-11 items-center rounded-xl px-4 font-semibold ${emergency ? "bg-red-600 text-white" : "border border-brand text-brand"}`}>{emergency ? "Take it — send a crew" : "Book a survey first"}</button>
      <button type="button" onClick={() => setMode("decline")} className="inline-flex min-h-11 items-center rounded-xl border border-edge px-4 font-semibold">Can&apos;t take it</button>
    </div>
  );
  if (mode === "quote") return (
    <div className="space-y-2">
      <QuoteForm requestId={id} earliest={earliest} />
      <button type="button" onClick={() => setMode("")} className="inline-flex min-h-10 items-center px-2 font-semibold text-mute">Back</button>
    </div>
  );
  return (
    <div className="space-y-2">
      {mode === "accept" ? (
        <>
          <label className="block text-sm font-semibold">{emergency ? "Crew expected at" : "Survey date and time"}
            <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={`${field} mt-1 block w-full sm:w-auto`} />
          </label>
          {crew.length > 0 && (
            <fieldset className="text-sm">
              <legend className="font-semibold">{emergency ? "Who's going?" : "Who's doing the survey?"} <span className="font-normal text-mute">— they get the job on their phone and tap “arrived” / “made safe”, so you don&apos;t have to</span></legend>
              <div className="mt-1 flex flex-wrap gap-2">
                {crew.map((w) => {
                  const on = team.includes(w.id);
                  return (
                    <label key={w.id} className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 ${on ? "border-brand bg-brand-tint" : w.lead ? "border-brand/60" : "border-edge"}`}>
                      <input type="checkbox" checked={on} onChange={() => setTeam((t) => (on ? t.filter((x) => x !== w.id) : [...t, w.id]))} className="size-5" />
                      <span>{w.name}<span className="block text-xs text-mute">{w.trade}{w.busy ? " · on another job today" : ""}</span></span>
                      {w.lead && <span className="rounded-full bg-brand-tint px-2 py-0.5 text-xs font-bold text-brand">Suggested</span>}
                    </label>
                  );
                })}
              </div>
              {!team.length && <p className="mt-1 text-xs text-mute">No one ticked: you (owner / office) get the call-out steps instead.</p>}
            </fieldset>
          )}
        </>
      ) : (
        <label className="block text-sm font-semibold">Reason the homeowner sees
          <select value={reason} onChange={(e) => setReason(e.target.value)} className={`${field} mt-1 block w-full sm:w-auto`}>
            {["Fully booked", "Outside our area", "Not a job we do", "Can't get there in time"].map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={() => mode === "accept"
          ? go(() => acceptRequest(id, new Date(at).toISOString(), team), emergency ? "✓ Emergency taken — the homeowner can see your crew is coming. It's in Jobs." : "✓ Survey booked — the homeowner has been told. Send your quote from Enquiries after the visit.")
          : go(() => declineRequest(id, reason), "Declined — the homeowner has been told.")}
          className="inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white disabled:opacity-60">{pending ? "Saving…" : mode === "accept" ? "Confirm" : "Send"}</button>
        <button type="button" onClick={() => setMode("")} className="inline-flex min-h-11 items-center px-2 font-semibold text-mute">Back</button>
      </div>
      {err && <p className="text-sm font-semibold text-bad">{err}</p>}
    </div>
  );
}
