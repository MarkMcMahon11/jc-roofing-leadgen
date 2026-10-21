"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createJob } from "@/lib/biz/job-actions";
import { Card, btnPrimary, input, label } from "../ui";

const TYPES = [["reslate", "Re-slate"], ["retile", "Re-tile"], ["repair", "Roof repair"], ["flat", "Flat roof (GRP)"], ["gutters", "Gutters & fascias"], ["chimney", "Chimney"], ["leadwork", "Leadwork"], ["insurance", "Storm damage (insurance)"]] as const;

export function NewJobForm({ showPrice = false }: { showPrice?: boolean }) {
  const [f, setF] = useState({ customerName: "", phone: "", email: "", address: "", town: "", type: "reslate" as (typeof TYPES)[number][0], title: "", quote: "", days: "2", startDate: "", old: false });
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Card>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><label className={label} htmlFor="cn">Customer name</label><input id="cn" className={input} value={f.customerName} onChange={set("customerName")} /></div>
        <div><label className={label} htmlFor="ph">Phone</label><input id="ph" className={input} inputMode="tel" value={f.phone} onChange={set("phone")} /></div>
        <div><label className={label} htmlFor="em">Email</label><input id="em" className={input} type="email" value={f.email} onChange={set("email")} /></div>
        <div><label className={label} htmlFor="ad">Site address</label><input id="ad" className={input} value={f.address} onChange={set("address")} /></div>
        <div><label className={label} htmlFor="tw">Town</label><input id="tw" className={input} value={f.town} onChange={set("town")} /></div>
        <div><label className={label} htmlFor="ty">Job type</label><select id="ty" className={input} value={f.type} onChange={set("type")}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div><label className={label} htmlFor="tt">Title (optional)</label><input id="tt" className={input} value={f.title} onChange={set("title")} placeholder="e.g. Rear slope re-slate" /></div>
        {showPrice && <div><label className={label} htmlFor="qv">Quoted price £ (ex VAT)</label><input id="qv" className={input} inputMode="decimal" value={f.quote} onChange={set("quote")} /></div>}
        <div><label className={label} htmlFor="dy">Working days</label><input id="dy" className={input} inputMode="numeric" value={f.days} onChange={set("days")} /></div>
        <div><label className={label} htmlFor="sd">Start date (leave empty if not accepted yet)</label><input id="sd" type="date" className={input} value={f.startDate} onChange={set("startDate")} /></div>
      </div>
      <label className="mt-3 flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={f.old} onChange={(e) => setF({ ...f, old: e.target.checked })} /> Building is older than 2000 (asbestos check needed before work)</label>
      {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
      <button className={`${btnPrimary} mt-4`} disabled={pending} onClick={() => start(async () => {
        setErr("");
        const r = await createJob({ customerName: f.customerName, phone: f.phone, email: f.email, address: f.address, town: f.town, type: f.type, title: f.title, quoteValue: Number(f.quote) || 0, days: Number(f.days) || 1, startDate: f.startDate, builtBefore2000: f.old });
        if (!r.ok) setErr(r.error); else router.push(`/r/jobs/${r.id}`);
      })}>{pending ? "Saving…" : "Save job"}</button>
    </Card>
  );
}
