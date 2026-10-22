"use client";
// Homeowner: the roofer says the emergency is made safe — what they did, photos, and whether a permanent repair is still
// needed. The homeowner confirms it's sorted, or tells the roofer it isn't (that reaches them as an urgent alert).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { answerMadeSafe } from "@/lib/biz/marketplace-actions";

export function MadeSafeAnswer({ token }: { token: string }) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const send = (ok: boolean) => start(async () => {
    setErr("");
    const r = await answerMadeSafe(token, ok, problem ?? "");
    if (r.ok) router.refresh(); else setErr(r.error ?? "Something went wrong.");
  });
  return (
    <div className="mt-3">
      {problem === null ? (
        <div className="flex flex-wrap gap-2" data-guide="Is it sorted? Tap “All good” — or tell the roofer what's still wrong" data-guide-p="3">
          <button type="button" disabled={pending} onClick={() => send(true)} className="inline-flex min-h-12 items-center rounded-xl bg-brand px-5 font-bold text-white disabled:opacity-60">👍 All good, thanks</button>
          <button type="button" onClick={() => setProblem("")} className="inline-flex min-h-12 items-center rounded-xl border-2 border-red-400 px-4 font-semibold text-bad">There&apos;s still a problem</button>
        </div>
      ) : (
        <div className="space-y-2">
          <label className="block text-sm font-semibold">What&apos;s still wrong?
            <textarea rows={3} maxLength={600} value={problem} onChange={(e) => setProblem(e.target.value)} placeholder="e.g. Still dripping in the back bedroom when it rains." className="mt-1 w-full rounded-xl border border-edge bg-card px-3 py-2 text-base" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={() => send(false)} className="inline-flex min-h-11 items-center rounded-xl bg-red-600 px-4 font-semibold text-white disabled:opacity-60">{pending ? "Sending…" : "Tell the roofer"}</button>
            <button type="button" onClick={() => setProblem(null)} className="inline-flex min-h-11 items-center px-2 font-semibold">Back</button>
          </div>
        </div>
      )}
      {err && <p className="mt-2 text-sm font-semibold text-bad">{err}</p>}
    </div>
  );
}
