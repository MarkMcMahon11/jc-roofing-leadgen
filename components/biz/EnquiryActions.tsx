"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { acceptRequest, declineRequest } from "@/lib/biz/marketplace-actions";

const field = "min-h-11 rounded-xl border border-edge bg-card px-3 text-base";

/** Accept (pick the survey / arrival time) or decline (with a reason the homeowner sees). */
export function EnquiryActions({ id, emergency, suggest }: { id: string; emergency: boolean; suggest: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"" | "accept" | "decline">("");
  const [at, setAt] = useState(suggest);
  const [reason, setReason] = useState("Fully booked");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const go = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) => start(async () => {
    setErr("");
    const r = await fn();
    if (r.ok) { window.dispatchEvent(new CustomEvent("rl-toast", { detail: done })); router.refresh(); } else setErr(r.error ?? "Something went wrong.");
  });
  if (!mode) return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setMode("accept")} className={`inline-flex min-h-11 items-center rounded-xl px-4 font-semibold text-white ${emergency ? "bg-red-600" : "bg-brand"}`}>{emergency ? "Take it — send a crew" : "Accept — book a survey"}</button>
      <button type="button" onClick={() => setMode("decline")} className="inline-flex min-h-11 items-center rounded-xl border border-edge px-4 font-semibold">Can&apos;t take it</button>
    </div>
  );
  return (
    <div className="space-y-2">
      {mode === "accept" ? (
        <label className="block text-sm font-semibold">{emergency ? "Crew expected at" : "Survey date and time"}
          <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={`${field} mt-1 block w-full sm:w-auto`} />
        </label>
      ) : (
        <label className="block text-sm font-semibold">Reason the homeowner sees
          <select value={reason} onChange={(e) => setReason(e.target.value)} className={`${field} mt-1 block w-full sm:w-auto`}>
            {["Fully booked", "Outside our area", "Not a job we do", "Can't get there in time"].map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={() => mode === "accept"
          ? go(() => acceptRequest(id, new Date(at).toISOString()), emergency ? "✓ Emergency taken — the homeowner can see your crew is coming. It's in Jobs." : "✓ Survey booked — the homeowner has been told. It's in Jobs as a quote.")
          : go(() => declineRequest(id, reason), "Declined — the homeowner has been told.")}
          className="inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white disabled:opacity-60">{pending ? "Saving…" : mode === "accept" ? "Confirm" : "Send"}</button>
        <button type="button" onClick={() => setMode("")} className="inline-flex min-h-11 items-center px-2 font-semibold text-mute">Back</button>
      </div>
      {err && <p className="text-sm font-semibold text-bad">{err}</p>}
    </div>
  );
}
