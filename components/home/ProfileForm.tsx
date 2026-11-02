"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteMyData, updateMyProfile } from "@/lib/biz/marketplace-actions";

type P = { name: string; phone: string; email: string; address: string; town: string; marketing: boolean };
const field = "min-h-11 w-full rounded-xl border border-edge bg-card px-3 text-base focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";

export function ProfileForm({ initial, towns }: { initial: P; towns: string[] }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const save = () => start(async () => { const r = await updateMyProfile(v); setMsg(r.ok ? { ok: true, text: "✓ Saved" } : { ok: false, text: r.error }); if (r.ok) router.refresh(); });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-semibold">Name<input id="p-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} autoComplete="name" className={`${field} mt-1`} /></label>
      <label className="text-sm font-semibold">Phone<input id="p-phone" type="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} autoComplete="tel" className={`${field} mt-1`} /></label>
      <label className="text-sm font-semibold">Email<input id="p-email" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} autoComplete="email" className={`${field} mt-1`} /></label>
      <label className="text-sm font-semibold">Town<select id="p-town" value={v.town} onChange={(e) => setV({ ...v, town: e.target.value })} className={`${field} mt-1`}>{towns.map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="text-sm font-semibold sm:col-span-2">Address<input id="p-address" value={v.address} onChange={(e) => setV({ ...v, address: e.target.value })} autoComplete="street-address" className={`${field} mt-1`} /></label>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5 text-sm sm:col-span-2"><input id="p-marketing" type="checkbox" checked={v.marketing} onChange={(e) => setV({ ...v, marketing: e.target.checked })} className="mt-0.5 size-5" />Yearly roof-check reminders and storm warnings</label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="button" disabled={pending} onClick={save} className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-60">{pending ? "Saving…" : "Save my details"}</button>
        {msg && <span className={`text-sm font-semibold ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</span>}
      </div>
    </div>
  );
}

export function DeleteMe() {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  if (!sure) return <button type="button" onClick={() => setSure(true)} className="inline-flex min-h-11 items-center rounded-xl border border-red-300 px-4 font-semibold text-bad">Delete my details</button>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-sm">
      Delete your profile and personal details from D&amp;G Roof Network? Open requests are cancelled.
      <button type="button" disabled={pending} onClick={() => start(async () => { await deleteMyData(); router.push("/find"); router.refresh(); })} className="inline-flex min-h-11 items-center rounded-xl bg-red-600 px-4 font-semibold text-white">Yes, delete</button>
      <button type="button" onClick={() => setSure(false)} className="inline-flex min-h-11 items-center px-2 font-semibold text-mute">Keep</button>
    </span>
  );
}
