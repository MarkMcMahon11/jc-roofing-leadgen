"use client";
import { useState } from "react";
import type { Worker } from "@/lib/types";
import { addCard, saveWorker } from "@/lib/biz/team-actions";
import { btnPrimary, input, label } from "@/components/ui";
import { useSave } from "@/components/biz/safety/useSave";

const Err = ({ err }: { err: string }) => (err ? <p role="alert" className="mt-2 text-sm text-bad">{err}</p> : null);

export function WorkerForm({ worker }: { worker?: Worker }) {
  const blank = { name: "", phone: "", kind: "employee" as Worker["kind"], trade: "Roofer", dayRate: "", cisStatus: "net20" as "gross" | "net20" | "net30", utr: "", verification: "", verifiedAt: "", insuranceExpires: "" };
  const init = worker ? { name: worker.name, phone: worker.phone, kind: worker.kind, trade: worker.trade, dayRate: String(worker.dayRate), cisStatus: worker.cis?.status ?? "net20", utr: worker.cis?.utr ?? "", verification: worker.cis?.verification ?? "", verifiedAt: worker.cis?.verifiedAt ?? "", insuranceExpires: worker.insuranceExpires ?? "" } : blank;
  const [f, setF] = useState(init);
  const { pending, err, run } = useSave();
  const k = worker?.id ?? "new";
  const set = (key: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [key]: e.target.value });
  const sub = f.kind === "subcontractor";
  return (
    <details className="mt-2">
      <summary className={worker ? "inline-flex min-h-10 cursor-pointer items-center text-sm font-medium text-brand" : `${btnPrimary} cursor-pointer list-none`}>{worker ? "Edit details" : "+ Add someone"}</summary>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><label className={label} htmlFor={`wn-${k}`}>Name</label><input id={`wn-${k}`} className={input} value={f.name} onChange={set("name")} /></div>
        <div><label className={label} htmlFor={`wp-${k}`}>Phone</label><input id={`wp-${k}`} className={input} inputMode="tel" value={f.phone} onChange={set("phone")} /></div>
        <div><label className={label} htmlFor={`wk-${k}`}>Employed or subbie</label><select id={`wk-${k}`} className={input} value={f.kind} onChange={set("kind")}><option value="employee">Employee</option><option value="subcontractor">Subcontractor</option></select></div>
        <div><label className={label} htmlFor={`wt-${k}`}>Trade</label><input id={`wt-${k}`} className={input} value={f.trade} onChange={set("trade")} /></div>
        <div><label className={label} htmlFor={`wr-${k}`}>Day rate £</label><input id={`wr-${k}`} className={input} inputMode="decimal" value={f.dayRate} onChange={set("dayRate")} /></div>
        {sub && (
          <>
            <div><label className={label} htmlFor={`wc-${k}`}>CIS status</label><select id={`wc-${k}`} className={input} value={f.cisStatus} onChange={set("cisStatus")}><option value="gross">Gross (no deduction)</option><option value="net20">Net 20% (registered)</option><option value="net30">Net 30% (not registered)</option></select></div>
            <div><label className={label} htmlFor={`wu-${k}`}>UTR (10 digits)</label><input id={`wu-${k}`} className={input} inputMode="numeric" value={f.utr} onChange={set("utr")} /></div>
            <div><label className={label} htmlFor={`wv-${k}`}>HMRC verification number</label><input id={`wv-${k}`} className={input} value={f.verification} onChange={set("verification")} placeholder="V1234567890" aria-describedby={`wvh-${k}`} /><p id={`wvh-${k}`} className="mt-1 text-xs text-mute">HMRC gives you this when you verify them online. It tells you the rate.</p></div>
            <div><label className={label} htmlFor={`wvd-${k}`}>Verified on</label><input id={`wvd-${k}`} type="date" className={input} value={f.verifiedAt} onChange={set("verifiedAt")} /></div>
            <div><label className={label} htmlFor={`wi-${k}`}>Public liability insurance expires</label><input id={`wi-${k}`} type="date" className={input} value={f.insuranceExpires} onChange={set("insuranceExpires")} /></div>
          </>
        )}
      </div>
      <button type="button" className={`${btnPrimary} mt-3`} disabled={pending} onClick={() => run(
        () => saveWorker({ id: worker?.id, name: f.name, phone: f.phone, kind: f.kind, trade: f.trade, dayRate: f.dayRate.trim() === "" ? NaN : Number(f.dayRate), cisStatus: sub ? f.cisStatus : undefined, utr: sub ? f.utr.replace(/\s/g, "") : undefined, verification: sub ? f.verification.replace(/\s/g, "") : undefined, verifiedAt: sub ? f.verifiedAt : undefined, insuranceExpires: sub ? f.insuranceExpires : undefined }),
        () => { if (!worker) setF(blank); },
      )}>{pending ? "Saving…" : worker ? "Save changes" : "Add to team"}</button>
      <Err err={err} />
    </details>
  );
}

const CARD_TYPES = ["CSCS", "IPAF", "PASMA", "First aid", "Asbestos awareness", "Working at height", "SSSTS"];
export function CardForm({ workerId }: { workerId: string }) {
  const [f, setF] = useState({ type: "CSCS", number: "", expires: "" });
  const { pending, err, run } = useSave();
  const set = (key: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [key]: e.target.value });
  return (
    <details className="mt-1">
      <summary className="inline-flex min-h-10 cursor-pointer items-center text-sm font-medium text-brand">+ Add or renew a card</summary>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div><label className={label} htmlFor={`ct-${workerId}`}>Card</label><select id={`ct-${workerId}`} className={input} value={f.type} onChange={set("type")}>{CARD_TYPES.map((t) => <option key={t}>{t}</option>)}</select></div>
        <div><label className={label} htmlFor={`cn-${workerId}`}>Number</label><input id={`cn-${workerId}`} className={input} value={f.number} onChange={set("number")} /></div>
        <div><label className={label} htmlFor={`ce-${workerId}`}>Expires</label><input id={`ce-${workerId}`} type="date" className={input} value={f.expires} onChange={set("expires")} /></div>
      </div>
      <button type="button" className={`${btnPrimary} mt-3`} disabled={pending} onClick={() => run(() => addCard(workerId, f), () => setF({ type: "CSCS", number: "", expires: "" }))}>{pending ? "Saving…" : "Save card"}</button>
      <Err err={err} />
    </details>
  );
}
