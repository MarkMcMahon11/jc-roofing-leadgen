"use client";
// Roofer crew on site: "We've received it" (signed for) while the supplier's van is there. The supplier's team is told who took it
// and their yard / manager sign it off as delivered — it also counts as the check-in, so nobody does it twice.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { approveRoofReceipt, receiveOnSite } from "@/lib/actions";
import { SignoffButton } from "./SignoffSheet";


export function ReceiveOnSiteForm({ id, myName, facts, items }: { id: string; myName: string; facts: [string, string][]; items: string[] }) {
  return (
    <div className="space-y-2 text-sm">
      <p className="font-semibold">🚚 The van&apos;s on its way. When it arrives, whoever takes the delivery signs for it here.</p>
      <SignoffButton
        label={<>📦 We&apos;ve received it — sign for it</>}
        submit={(v) => receiveOnSite(id, v)}
        config={{
          title: "Sign for the delivery", intro: "Whoever took the delivery signs here — the supplier is told straight away.", facts, items,
          nameLabel: "Who took it?", defaultName: myName, rolePlaceholder: "e.g. Site foreman", photo: "none",
          submitLabel: "Send to the supplier", done: "✓ Signed and sent — the supplier knows you've got it.",
        }}
      />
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
