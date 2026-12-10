"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteTimesheet, fixTimesheet } from "@/lib/biz/clock-actions";
import { btnPrimary, field, linkBtn } from "@/components/ui";

export function FixShift({ id, inHm, outHm }: { id: string; inHm: string; outHm: string }) {
  const [a, setA] = useState(inHm);
  const [b, setB] = useState(outHm);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => ReturnType<typeof fixTimesheet>) => {
    setErr("");
    start(async () => {
      const r = await fn();
      if (!r.ok) setErr(r.error);
      else router.refresh();
    });
  };
  return (
    <div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-mute">In<input type="time" className={`${field("w-32")} block`} value={a} onChange={(e) => setA(e.target.value)} /></label>
        <label className="text-xs text-mute">Out<input type="time" className={`${field("w-32")} block`} value={b} onChange={(e) => setB(e.target.value)} /></label>
        <button type="button" className={btnPrimary} disabled={pending || !a || !b} onClick={() => run(() => fixTimesheet(id, a, b))}>{pending ? "Saving…" : "Save"}</button>
        <button type="button" className={`${linkBtn} text-bad`} disabled={pending} onClick={() => { if (window.confirm("Remove this shift? Only do this if it was entered by mistake.")) run(() => deleteTimesheet(id)); }}>Remove</button>
      </div>
      {err && <p role="alert" className="mt-1 text-sm text-bad">{err}</p>}
    </div>
  );
}
