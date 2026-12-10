"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { askClockOut } from "@/lib/biz/clock-actions";
import { btnPrimary, field } from "@/components/ui";

/** Forgot to clock out: the worker says when they finished; it goes to the owner / office to approve. */
export function AskFix({ id, sent }: { id: string; sent?: string }) {
  const [out, setOut] = useState(sent ?? "");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-mute">I finished at<input type="time" className={`${field("w-32")} block`} value={out} onChange={(e) => setOut(e.target.value)} /></label>
        <label className="min-w-40 flex-1 text-xs text-mute">Note (optional)<input className={`${field("w-full")} block`} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. phone died" /></label>
        <button type="button" className={btnPrimary} disabled={pending || !out} onClick={() => { setErr(""); start(async () => { const r = await askClockOut(id, out, note); if (!r.ok) setErr(r.error); else router.refresh(); }); }}>{pending ? "Sending…" : sent ? "Change" : "Send to the office"}</button>
      </div>
      {err && <p role="alert" className="mt-1 text-sm text-bad">{err}</p>}
    </div>
  );
}
