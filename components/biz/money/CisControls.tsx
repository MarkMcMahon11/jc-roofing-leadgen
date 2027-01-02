"use client";
// Small controls on the CIS screen: materials a subcontractor supplied, and the employer reference.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setCisMaterials, setCisRef } from "@/lib/biz/cis-actions";

const box = "min-h-10 rounded-lg border border-slate-400 bg-white px-2 text-base tabular focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const run = (f: () => Promise<{ ok: boolean; error?: string }>) => start(async () => { setErr(""); const r = await f(); if (!r.ok) setErr(r.error ?? "Couldn't save."); else router.refresh(); });
  return { pending, err, run };
}

export function CisMaterialsInput({ month, workerId, name, amount, locked }: { month: string; workerId: string; name: string; amount: number; locked: boolean }) {
  const [v, setV] = useState(amount ? String(amount) : "");
  const { pending, err, run } = useRun();
  const n = v.trim() === "" ? 0 : Number(v.replace(/[£,\s]/g, ""));
  const changed = Number.isFinite(n) && n !== amount;
  if (locked) return <span className="tabular">£{amount.toFixed(2)}</span>;
  return (
    <span className="inline-flex flex-col">
      <span className="inline-flex items-center gap-1">
        <span aria-hidden>£</span>
        <input aria-label={`Materials ${name} supplied`} className={`${box} w-24`} inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} placeholder="0" />
        {changed && <button type="button" disabled={pending} onClick={() => run(() => setCisMaterials(month, workerId, n))} className="min-h-10 rounded-lg bg-brand px-2 text-sm font-semibold text-white disabled:opacity-50">{pending ? "…" : "Save"}</button>}
      </span>
      {err && <span role="alert" className="text-xs text-bad">{err}</span>}
    </span>
  );
}

export function CisRefForm({ current }: { current?: string }) {
  const [v, setV] = useState(current ?? "");
  const { pending, err, run } = useRun();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div>
        <label htmlFor="cisref" className="mb-1 block text-sm font-semibold">Employer (PAYE) reference</label>
        <input id="cisref" className={`${box} w-48`} value={v} onChange={(e) => setV(e.target.value)} placeholder="123/AB45678" aria-describedby="cisref-h" />
      </div>
      <button type="button" disabled={pending || v.trim().toUpperCase() === (current ?? "")} onClick={() => run(() => setCisRef(v))} className="min-h-10 rounded-lg border border-edge bg-white px-3 text-sm font-semibold text-ink disabled:opacity-50">{pending ? "Saving…" : "Save"}</button>
      <p id="cisref-h" className="w-full text-xs text-mute">On your HMRC letters when you registered as a contractor. It goes on every statement.</p>
      {err && <p role="alert" className="w-full text-sm text-bad">{err}</p>}
    </div>
  );
}
