"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { logLeftover } from "@/lib/biz/profit-actions";
import { btnPrimary, field, input, linkBtn } from "@/components/ui";

export function LeftoverForm({ jobId, supplierId, sku, max, jobs }: { jobId: string; supplierId: string; sku: string; max: number; jobs: { id: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState("");
  const [action, setAction] = useState("return");
  const [to, setTo] = useState(jobs[0]?.id ?? "");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!open) return <button type="button" className={`${linkBtn} text-brand`} onClick={() => setOpen(true)}>Log leftover…</button>;
  return (
    <div className="mt-1 space-y-2 rounded-lg bg-slate-50 p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <input className={field("w-24")} inputMode="numeric" placeholder="Qty" aria-label="Leftover quantity" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, "").slice(0, 6))} />
        <span className="text-xs text-mute">of up to {max}</span>
      </div>
      <select className={input} value={action} onChange={(e) => setAction(e.target.value)} aria-label="What to do with it">
        <option value="return">Return to supplier for credit</option>
        <option value="next_job" disabled={!jobs.length}>Use on next job</option>
        <option value="store">Keep in van / yard</option>
      </select>
      {action === "next_job" && (
        <select className={input} value={to} onChange={(e) => setTo(e.target.value)} aria-label="Which job">
          {jobs.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}
        </select>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnPrimary} disabled={pending || !qty || Number(qty) < 1} onClick={() => {
          setErr("");
          start(async () => {
            const r = await logLeftover(jobId, supplierId, sku, Number(qty), action, action === "next_job" ? to : "");
            if (!r.ok) setErr(r.error);
            else { setOpen(false); setQty(""); router.refresh(); }
          });
        }}>{pending ? "Saving…" : action === "return" ? "Ask supplier for credit" : "Save"}</button>
        <button type="button" className={`${linkBtn} text-mute`} onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
    </div>
  );
}
