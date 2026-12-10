"use client";
// Owner's Money watch: approve or reject held staff orders; verify each other finding or flag it to look into.
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import type { Finding } from "@/lib/biz/moneywatch";
import { approveHeldOrder, checkFinding, rejectHeldOrder } from "@/lib/biz/moneywatch-actions";

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ICON: Record<Finding["kind"], string> = { held: "⏸️", short: "📦", swap: "🔁", loss: "📉", writeoff: "🗑️", shortpick: "📦" };

export function MoneyWatchList({ findings }: { findings: Finding[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  const [err, setErr] = useState("");
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) => start(async () => {
    setErr("");
    const r = await fn();
    if (r.ok) { window.dispatchEvent(new CustomEvent("rl-toast", { detail: done })); setRejecting(null); setWhy(""); router.refresh(); } else setErr(r.error ?? "Something went wrong.");
  });
  if (!findings.length) return <p className="flex items-center gap-2 rounded-xl bg-good-tint p-4 text-sm font-semibold text-good"><ShieldCheck size={18} aria-hidden />All clear — nothing waiting for you to check.</p>;
  return (
    <ul className="space-y-3">
      {findings.map((f, i) => (
        <li key={f.key} className="rounded-2xl border border-edge bg-card p-4" style={f.kind === "held" ? { borderColor: "#f59e0b" } : f.verdict ? { borderColor: "#f87171" } : undefined} {...(i === 0 ? { "data-guide": f.kind === "held" ? "Approve or reject this order — the supplier won't see it until you do" : "Check this and tap Verified, or Look into it", "data-guide-p": "3" } : {})}>
          <div className="flex flex-wrap items-start gap-3">
            <span aria-hidden className="text-2xl">{ICON[f.kind]}</span>
            <div className="min-w-0 flex-1 basis-60">
              <p className="font-semibold">{f.title}{f.verdict && <span className="ml-2 rounded-full bg-bad-tint px-2 py-0.5 text-xs font-bold text-bad">Looking into it</span>}</p>
              <p className="mt-0.5 text-sm text-mute">{f.detail}</p>
              <Link href={f.href} className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-brand">Open →</Link>
            </div>
            {f.amount != null && <p className="text-xl font-bold tabular">{gbp(f.amount)}</p>}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {f.kind === "held" ? (
              rejecting === f.heldId ? (
                <div className="flex w-full flex-wrap items-end gap-2">
                  <label className="min-w-0 flex-1 basis-full text-sm font-semibold sm:basis-60">Why not? <span className="font-normal text-mute">(they&apos;re told)</span><input value={why} onChange={(e) => setWhy(e.target.value)} maxLength={200} placeholder="e.g. Already ordered on HR-1540 / too many — 40 is enough" className="mt-1 min-h-11 w-full rounded-xl border border-edge bg-card px-3" /></label>
                  <button type="button" disabled={pending} onClick={() => run(() => rejectHeldOrder(f.heldId!, why), "Order not sent — they've been told why.")} className="inline-flex min-h-11 items-center rounded-xl bg-red-600 px-4 font-semibold text-white disabled:opacity-60">Don&apos;t send</button>
                  <button type="button" onClick={() => setRejecting(null)} className="inline-flex min-h-11 items-center px-2 font-semibold">Back</button>
                </div>
              ) : (
                <>
                  <button type="button" disabled={pending} onClick={() => run(() => approveHeldOrder(f.heldId!), "✓ Approved — sent to the supplier.")} className="inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white disabled:opacity-60">✓ Approve &amp; send</button>
                  <button type="button" onClick={() => { setRejecting(f.heldId!); setWhy(""); }} className="inline-flex min-h-11 items-center rounded-xl border border-edge px-4 font-semibold">Reject</button>
                </>
              )
            ) : (
              <>
                <button type="button" disabled={pending} onClick={() => run(() => checkFinding(f.key, "ok", ""), "✓ Verified — recorded.")} className="inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white disabled:opacity-60">Verified ✓</button>
                {!f.verdict && <button type="button" disabled={pending} onClick={() => run(() => checkFinding(f.key, "investigate", ""), "Flagged — it stays here until you verify it.")} className="inline-flex min-h-11 items-center rounded-xl border border-edge px-4 font-semibold">Look into it</button>}
              </>
            )}
          </div>
        </li>
      ))}
      {err && <li className="text-sm font-semibold text-bad">{err}</li>}
    </ul>
  );
}
