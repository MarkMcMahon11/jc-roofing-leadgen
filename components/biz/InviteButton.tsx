"use client";
import { useState, useTransition } from "react";
import { createInvite } from "@/lib/biz/assign-actions";
import { btnGhost } from "../ui";

export function InviteButton({ workerId, name }: { workerId: string; name: string }) {
  const [link, setLink] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="min-w-0">
      <button className={btnGhost} disabled={pending} onClick={() => start(async () => {
        setErr("");
        const r = await createInvite(workerId);
        if (!r.ok) return setErr(r.error);
        const url = `${window.location.origin}/join/${r.id}`;
        setLink(url);
        try { await navigator.clipboard.writeText(url); } catch { /* shown below to copy by hand */ }
      })}>{pending ? "Making link…" : "Invite to the app"}</button>
      {link && <p className="mt-1 break-all text-xs">Link copied — send it to {name.split(" ")[0]} on WhatsApp: <span className="font-mono">{link}</span></p>}
      {err && <p className="mt-1 text-xs text-bad">{err}</p>}
    </div>
  );
}
