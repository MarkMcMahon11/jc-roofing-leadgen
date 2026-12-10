"use client";
import { useState } from "react";
import { addHire } from "@/lib/biz/hire-actions";
import { btnPrimary, input, label } from "@/components/ui";
import { useSave } from "@/components/biz/safety/useSave";

export function HireForm({ jobs, today }: { jobs: { id: string; label: string }[]; today: string }) {
  const blank = { item: "", company: "", jobId: "", onHire: today, dailyRate: "" };
  const [f, setF] = useState(blank);
  const { pending, err, run } = useSave();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><label className={label} htmlFor="hi-item">What&apos;s on hire</label><input id="hi-item" className={input} value={f.item} onChange={set("item")} placeholder="e.g. Scaffold tower 6 m" /></div>
        <div><label className={label} htmlFor="hi-co">Hire company</label><input id="hi-co" className={input} value={f.company} onChange={set("company")} /></div>
        <div><label className={label} htmlFor="hi-job">For job</label><select id="hi-job" className={input} value={f.jobId} onChange={set("jobId")}><option value="">Not for a job (yard / general)</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}</select></div>
        <div><label className={label} htmlFor="hi-on">On hire from</label><input id="hi-on" type="date" className={input} value={f.onHire} onChange={set("onHire")} /></div>
        <div><label className={label} htmlFor="hi-rate">Daily rate £</label><input id="hi-rate" className={input} inputMode="decimal" value={f.dailyRate} onChange={set("dailyRate")} /></div>
      </div>
      <button type="button" className={`${btnPrimary} mt-3`} disabled={pending} onClick={() => run(
        () => addHire({ item: f.item, company: f.company, jobId: f.jobId, onHire: f.onHire, dailyRate: f.dailyRate.trim() === "" ? NaN : Number(f.dailyRate) }),
        () => setF(blank),
      )}>{pending ? "Saving…" : "Add hire"}</button>
      {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
    </div>
  );
}
