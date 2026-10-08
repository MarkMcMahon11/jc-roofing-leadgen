"use client";
import { useState } from "react";
import type { Job } from "@/lib/types";
import { saveScaffold, saveSkip, setAsbestos, signRams, updateRams } from "@/lib/biz/safety-actions";
import { btnGhost, btnPrimary, input, label } from "@/components/ui";
import { useSave } from "./useSave";

const Err = ({ err }: { err: string }) => (err ? <p role="alert" className="mt-2 text-sm text-bad">{err}</p> : null);

export function SignRams({ jobId, unsigned }: { jobId: string; unsigned: { id: string; name: string }[] }) {
  const [who, setWho] = useState(unsigned[0]?.id ?? "");
  const { pending, err, run } = useSave();
  if (!unsigned.length) return null;
  const pick = unsigned.some((u) => u.id === who) ? who : unsigned[0].id;
  return (
    <div className="mt-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label className={label} htmlFor={`rams-${jobId}`}>Who&apos;s signing?</label>
          <select id={`rams-${jobId}`} className={input} value={pick} onChange={(e) => setWho(e.target.value)}>
            {unsigned.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </div>
        <button type="button" className={btnPrimary} disabled={pending} onClick={() => run(() => signRams(jobId, pick))}>{pending ? "Saving…" : "I've read it"}</button>
      </div>
      <Err err={err} />
    </div>
  );
}

export function RamsEditor({ jobId, hazards, method }: { jobId: string; hazards: string[]; method: string }) {
  const [h, setH] = useState(hazards.join("\n"));
  const [m, setM] = useState(method);
  const { pending, err, run } = useSave();
  return (
    <details className="mt-3">
      <summary className="inline-flex min-h-10 cursor-pointer items-center text-sm font-medium text-brand">Edit RAMS for this job</summary>
      <div className="mt-2 space-y-3">
        <div><label className={label} htmlFor={`hz-${jobId}`}>Hazards (one per line)</label><textarea id={`hz-${jobId}`} rows={5} className={`${input} py-2`} value={h} onChange={(e) => setH(e.target.value)} /></div>
        <div><label className={label} htmlFor={`mt-${jobId}`}>Method</label><textarea id={`mt-${jobId}`} rows={4} className={`${input} py-2`} value={m} onChange={(e) => setM(e.target.value)} /></div>
        <p className="text-xs text-mute">Saving a change means the crew has to sign again.</p>
        <button type="button" className={btnPrimary} disabled={pending} onClick={() => run(() => updateRams(jobId, { hazards: h.split("\n").map((x) => x.trim()).filter(Boolean), method: m.trim() }))}>{pending ? "Saving…" : "Save RAMS"}</button>
        <Err err={err} />
      </div>
    </details>
  );
}

export function ScaffoldForm({ jobId, scaffold }: { jobId: string; scaffold?: Job["scaffold"] }) {
  const [f, setF] = useState({ company: scaffold?.company ?? "", erectedAt: scaffold?.erectedAt ?? "", lastInspection: scaffold?.lastInspection ?? "", struckAt: scaffold?.struckAt ?? "" });
  const { pending, err, run } = useSave();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <details className="mt-2">
      <summary className="inline-flex min-h-10 cursor-pointer items-center text-sm font-medium text-brand">{scaffold ? "Edit scaffold" : "+ Add scaffold"}</summary>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className={label} htmlFor={`sc-co-${jobId}`}>Scaffold company</label><input id={`sc-co-${jobId}`} className={input} value={f.company} onChange={set("company")} /></div>
        <div><label className={label} htmlFor={`sc-up-${jobId}`}>Put up</label><input id={`sc-up-${jobId}`} type="date" className={input} value={f.erectedAt} onChange={set("erectedAt")} /></div>
        <div><label className={label} htmlFor={`sc-in-${jobId}`}>Last inspection</label><input id={`sc-in-${jobId}`} type="date" className={input} value={f.lastInspection} onChange={set("lastInspection")} /></div>
        <div><label className={label} htmlFor={`sc-dn-${jobId}`}>Taken down (struck)</label><input id={`sc-dn-${jobId}`} type="date" className={input} value={f.struckAt} onChange={set("struckAt")} /></div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={btnPrimary} disabled={pending} onClick={() => run(() => saveScaffold(jobId, f))}>{pending ? "Saving…" : "Save scaffold"}</button>
        {scaffold && <button type="button" className={btnGhost} disabled={pending} onClick={() => window.confirm("Remove the scaffold from this job?") && run(() => saveScaffold(jobId, null))}>No scaffold on this job</button>}
      </div>
      <Err err={err} />
    </details>
  );
}

export function SkipForm({ jobId, skip }: { jobId: string; skip?: Job["skip"] }) {
  const [f, setF] = useState({ company: skip?.company ?? "", size: skip?.size ?? "8 yard", deliveredAt: skip?.deliveredAt ?? "", collectedAt: skip?.collectedAt ?? "", wtnRef: skip?.wtnRef ?? "", permitNeeded: !!skip?.permitNeeded, permitRef: skip?.permitRef ?? "" });
  const { pending, err, run } = useSave();
  const set = (k: Exclude<keyof typeof f, "permitNeeded">) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <details className="mt-2">
      <summary className="inline-flex min-h-10 cursor-pointer items-center text-sm font-medium text-brand">{skip ? "Edit skip & waste" : "+ Add skip"}</summary>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><label className={label} htmlFor={`sk-co-${jobId}`}>Skip company</label><input id={`sk-co-${jobId}`} className={input} value={f.company} onChange={set("company")} /></div>
        <div><label className={label} htmlFor={`sk-sz-${jobId}`}>Size</label><input id={`sk-sz-${jobId}`} className={input} value={f.size} onChange={set("size")} /></div>
        <div><label className={label} htmlFor={`sk-dl-${jobId}`}>Delivered</label><input id={`sk-dl-${jobId}`} type="date" className={input} value={f.deliveredAt} onChange={set("deliveredAt")} /></div>
        <div><label className={label} htmlFor={`sk-cl-${jobId}`}>Collected</label><input id={`sk-cl-${jobId}`} type="date" className={input} value={f.collectedAt} onChange={set("collectedAt")} /></div>
        <div className="sm:col-span-2"><label className={label} htmlFor={`sk-wt-${jobId}`}>Waste transfer note ref</label><input id={`sk-wt-${jobId}`} className={input} value={f.wtnRef} onChange={set("wtnRef")} placeholder="From the skip company's ticket" /></div>
        <label className="flex min-h-10 items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="size-5" checked={f.permitNeeded} onChange={(e) => setF({ ...f, permitNeeded: e.target.checked })} /> Skip sits on the road or pavement (council permit needed)</label>
        {f.permitNeeded && <div className="sm:col-span-2"><label className={label} htmlFor={`sk-pm-${jobId}`}>Permit ref</label><input id={`sk-pm-${jobId}`} className={input} value={f.permitRef} onChange={set("permitRef")} /></div>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={btnPrimary} disabled={pending} onClick={() => run(() => saveSkip(jobId, f))}>{pending ? "Saving…" : "Save skip"}</button>
        {skip && <button type="button" className={btnGhost} disabled={pending} onClick={() => window.confirm("Remove the skip from this job?") && run(() => saveSkip(jobId, null))}>No skip on this job</button>}
      </div>
      <Err err={err} />
    </details>
  );
}

const ASB = [["not_needed", "Not needed"], ["survey_booked", "Survey booked"], ["survey_clear", "Survey clear"], ["found", "Asbestos found"]] as const;
export function AsbestosSelect({ jobId, value }: { jobId: string; value: string }) {
  const { pending, err, run } = useSave();
  return (
    <div className="mt-2">
      <label className={label} htmlFor={`asb-${jobId}`}>Asbestos check</label>
      <select id={`asb-${jobId}`} className={input} value={value} disabled={pending} onChange={(e) => run(() => setAsbestos(jobId, e.target.value))}>
        {ASB.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <Err err={err} />
    </div>
  );
}
