"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { issueGuarantee } from "@/lib/biz/photo-actions";
import { btnPrimary, field } from "@/components/ui";

export function GuaranteeForm({ jobId, years: initial }: { jobId: string; years: number }) {
  const [years, setYears] = useState(String(initial));
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          <span className="mb-1 block font-medium">Years</span>
          <input className={field("w-24")} inputMode="numeric" value={years} onChange={(e) => setYears(e.target.value.replace(/\D/g, "").slice(0, 2))} aria-label="Guarantee years" />
        </label>
        <button type="button" className={btnPrimary} disabled={pending || !years} onClick={() => {
          setErr("");
          start(async () => {
            const r = await issueGuarantee(jobId, Number(years));
            if (!r.ok) setErr(r.error);
            else router.refresh();
          });
        }}>{pending ? "Saving…" : "Issue guarantee"}</button>
      </div>
      {err && <p role="alert" className="mt-1 text-sm text-bad">{err}</p>}
    </div>
  );
}
