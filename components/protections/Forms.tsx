"use client";
// Forms for the protections: a roofing company's public liability insurance, and the system owner's company details
// and the network's own policies. The server checks everything again (lib/biz/protections-actions.ts).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveCompany, saveLiability, saveOwnInsurance } from "@/lib/biz/protections-actions";
import { COVER_OPTIONS } from "@/lib/biz/protections";
import { btnPrimary } from "../ui";

const box = "min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
const lab = "mb-1 block text-sm font-semibold";

function useSave() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = (f: () => Promise<{ ok: boolean; error?: string }>, done: string) => start(async () => {
    setMsg(null);
    const r = await f();
    setMsg(r.ok ? { ok: true, text: done } : { ok: false, text: r.error ?? "Couldn't save." });
    if (r.ok) router.refresh();
  });
  return { pending, msg, run };
}
const Msg = ({ msg }: { msg: { ok: boolean; text: string } | null }) =>
  msg ? <p role={msg.ok ? "status" : "alert"} className={`mt-3 text-sm font-semibold ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</p> : null;

export function LiabilityForm({ current }: { current?: { insurer: string; cover: number; expires: string } }) {
  const [v, setV] = useState({ insurer: current?.insurer ?? "", cover: current ? String(current.cover) : "", expires: current?.expires ?? "" });
  const { pending, msg, run } = useSave();
  return (
    <form onSubmit={(e) => { e.preventDefault(); run(() => saveLiability(v), "Saved. We'll check the certificate and tell you when it's done."); }}>
      <div className="grid gap-4 sm:grid-cols-3">
        <div><label htmlFor="pl-insurer" className={lab}>Insurer</label><input id="pl-insurer" className={box} value={v.insurer} onChange={(e) => setV({ ...v, insurer: e.target.value })} /></div>
        <div>
          <label htmlFor="pl-cover" className={lab}>Cover</label>
          <select id="pl-cover" className={box} value={v.cover} onChange={(e) => setV({ ...v, cover: e.target.value })}>
            <option value="">Pick…</option>
            {COVER_OPTIONS.map((c) => <option key={c} value={c}>£{c} million</option>)}
          </select>
        </div>
        <div><label htmlFor="pl-expires" className={lab}>Policy ends</label><input id="pl-expires" type="date" className={box} value={v.expires} onChange={(e) => setV({ ...v, expires: e.target.value })} /></div>
      </div>
      <button disabled={pending} className={`${btnPrimary} mt-4`}>{pending ? "Saving…" : current ? "Save the renewal" : "Save"}</button>
      <Msg msg={msg} />
    </form>
  );
}

type Company = { name: string; number: string; tradingAs: string; ico: string; email: string; address: string };
export function CompanyForm({ current }: { current?: Company }) {
  const [v, setV] = useState<Company>(current ?? { name: "", number: "", tradingAs: "RoofBridge", ico: "", email: "", address: "" });
  const { pending, msg, run } = useSave();
  const f = (k: keyof Company, label: string, hint?: string, type = "text") => (
    <div>
      <label htmlFor={`co-${k}`} className={lab}>{label}</label>
      <input id={`co-${k}`} type={type} className={box} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} aria-describedby={hint ? `co-${k}-h` : undefined} />
      {hint && <p id={`co-${k}-h`} className="mt-1 text-xs text-mute">{hint}</p>}
    </div>
  );
  return (
    <form onSubmit={(e) => { e.preventDefault(); run(() => saveCompany(v), "Saved. The privacy notice now shows these details."); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        {f("name", "Registered company name", "As on Companies House, e.g. Maximus Studios Ltd.")}
        {f("number", "Company number", "8 characters, e.g. SC123456 for a Scottish company.")}
        {f("tradingAs", "Trading as", "The name people see.")}
        {f("ico", "ICO registration number", "From the ICO once the data protection fee is paid, e.g. ZA123456. Leave empty until then.")}
        {f("email", "Privacy contact email", "Where people ask for or about their data.", "email")}
        {f("address", "Registered office address (optional)")}
      </div>
      <button disabled={pending} className={`${btnPrimary} mt-4`}>{pending ? "Saving…" : "Save company details"}</button>
      <Msg msg={msg} />
    </form>
  );
}

export function OwnInsuranceForm({ kind, label, current }: { kind: "pi" | "cyber"; label: string; current?: { insurer: string; expires: string } }) {
  const [v, setV] = useState({ insurer: current?.insurer ?? "", expires: current?.expires ?? "" });
  const { pending, msg, run } = useSave();
  return (
    <form onSubmit={(e) => { e.preventDefault(); run(() => saveOwnInsurance(kind, v), v.insurer.trim() ? "Saved. You'll be reminded 30 and 7 days before it ends." : "Removed."); }}>
      <p className="text-sm font-semibold">{label}</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
        <div><label htmlFor={`own-${kind}-i`} className="mb-1 block text-xs font-semibold text-mute">Insurer</label><input id={`own-${kind}-i`} className={box} value={v.insurer} onChange={(e) => setV({ ...v, insurer: e.target.value })} /></div>
        <div><label htmlFor={`own-${kind}-e`} className="mb-1 block text-xs font-semibold text-mute">Policy ends</label><input id={`own-${kind}-e`} type="date" className={box} value={v.expires} onChange={(e) => setV({ ...v, expires: e.target.value })} /></div>
        <button disabled={pending} className="min-h-11 rounded-lg border border-edge bg-white px-4 text-sm font-semibold text-ink disabled:opacity-50">{pending ? "Saving…" : "Save"}</button>
      </div>
      <Msg msg={msg} />
    </form>
  );
}
