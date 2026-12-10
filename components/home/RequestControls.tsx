"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cancelRequest } from "@/lib/biz/marketplace-actions";

/** Keeps the tracking page fresh while the request is open. */
export function AutoRefresh({ every = 45 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) router.refresh(); }, every * 1000); return () => clearInterval(t); }, [router, every]);
  return null;
}

export function CancelRequest({ token }: { token: string }) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  if (!sure) return <button type="button" onClick={() => setSure(true)} className="inline-flex min-h-11 items-center rounded-xl border border-edge px-4 font-semibold">Cancel this request</button>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="text-sm">Cancel it? The roofers will be told.</span>
      <button type="button" disabled={pending} onClick={() => start(async () => { const r = await cancelRequest(token); if (r.ok) router.refresh(); else setErr(r.error); })} className="inline-flex min-h-11 items-center rounded-xl bg-red-600 px-4 font-semibold text-white disabled:opacity-60">Yes, cancel</button>
      <button type="button" onClick={() => setSure(false)} className="inline-flex min-h-11 items-center px-2 font-semibold text-mute">Keep it</button>
      {err && <span className="text-sm font-semibold text-bad">{err}</span>}
    </span>
  );
}
