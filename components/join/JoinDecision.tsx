"use client";
// System owner: approve a company asking to join, or decline it with an optional reason (it goes in the text to them).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { approveRequest, declineRequest } from "@/lib/biz/join-actions";
import { btnDanger, btnGhost, btnPrimary } from "../ui";

export function JoinDecision({ id, company }: { id: string; company: string }) {
  const [mode, setMode] = useState<"" | "decline">("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => ReturnType<typeof approveRequest>) => start(async () => {
    setErr("");
    const r = await fn();
    if (r.ok) router.refresh(); else setErr(r.error);
  });
  return (
    <div className="mt-3">
      {mode === "decline" ? (
        <div>
          <label htmlFor={`why-${id}`} className="mb-1 block text-sm font-semibold">Why not? <span className="font-normal text-mute">(optional, goes in the text to them)</span></label>
          <textarea id={`why-${id}`} rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className="w-full rounded-lg border border-edge bg-white px-3 py-2 text-sm" placeholder="e.g. We only cover Dumfries & Galloway for now." />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={pending} className={btnDanger} onClick={() => run(() => declineRequest(id, reason))}>{pending ? "Saving…" : `Decline ${company}`}</button>
            <button type="button" disabled={pending} className={btnGhost} onClick={() => setMode("")}>Back</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={pending} className={btnPrimary} onClick={() => run(() => approveRequest(id))}>{pending ? "Saving…" : "Approve: put them on the network"}</button>
          <button type="button" disabled={pending} className={btnGhost} onClick={() => setMode("decline")}>Decline…</button>
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-sm font-semibold text-bad">{err}</p>}
    </div>
  );
}
