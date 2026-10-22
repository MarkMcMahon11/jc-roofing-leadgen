"use client";
// Roofer crew on site: "We've received it" while the supplier's van is there. The supplier's team is told who took it
// and their yard / manager sign it off as delivered — it also counts as the check-in, so nobody does it twice.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { approveRoofReceipt, receiveOnSite } from "@/lib/actions";

const field = "min-h-11 w-full rounded-xl border border-edge bg-card px-3 text-base";

export function ReceiveOnSiteForm({ id, myName }: { id: string; myName: string }) {
  const router = useRouter();
  const [name, setName] = useState(myName);
  const [ok, setOk] = useState<boolean | null>(null);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const send = () => start(async () => {
    setErr("");
    const r = await receiveOnSite(id, name, ok === true, note);
    if (r.ok) { window.dispatchEvent(new CustomEvent("rl-toast", { detail: "✓ Sent — the supplier knows you've got it." })); router.refresh(); } else setErr(r.error ?? "Something went wrong.");
  });
  return (
    <div className="space-y-3 text-sm">
      <p className="font-semibold">🚚 The van&apos;s on its way. When it arrives and you take the delivery, tell the supplier here.</p>
      <label className="block font-semibold">Who took it?<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={`${field} mt-1`} /></label>
      <fieldset>
        <legend className="font-semibold">Is everything there?</legend>
        <div className="mt-1 grid gap-2 sm:grid-cols-2">
          {([[true, "Yes — all there"], [false, "Something's wrong / missing"]] as const).map(([v, label]) => (
            <label key={String(v)} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 ${ok === v ? "border-brand bg-brand-tint" : "border-edge"}`}><input type="radio" name={`ok-${id}`} checked={ok === v} onChange={() => setOk(v)} className="size-5" />{label}</label>
          ))}
        </div>
      </fieldset>
      {ok === false && <label className="block font-semibold">What&apos;s wrong?<textarea rows={2} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. 70 slates not 80, one roll of lead missing" className={`${field} mt-1 py-2`} /></label>}
      <button type="button" disabled={pending || ok === null} onClick={send} className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand px-4 text-base font-bold text-white disabled:opacity-60">{pending ? "Sending…" : "📦 We've received it"}</button>
      {err && <p className="font-semibold text-bad">{err}</p>}
    </div>
  );
}

export function ApproveRoofReceipt({ id }: { id: string }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" disabled={pending} onClick={() => start(async () => {
        setErr("");
        const r = await approveRoofReceipt(id);
        if (r.ok) { window.dispatchEvent(new CustomEvent("rl-toast", { detail: "✓ Signed off — marked delivered." })); router.refresh(); } else setErr(r.error ?? "Something went wrong.");
      })} className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand px-4 text-base font-bold text-white disabled:opacity-60">{pending ? "Signing off…" : "✓ Approve — mark delivered"}</button>
      {err && <p className="mt-1 text-sm font-semibold text-bad">{err}</p>}
    </>
  );
}
