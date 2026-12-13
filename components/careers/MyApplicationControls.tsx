"use client";
// The applicant's own buttons: hide / put back up, "I've found work", change it, delete everything.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { EyeOff, PartyPopper, Pencil, RotateCw, Trash2 } from "lucide-react";
import { deleteApplication, foundWork, setApplicationLive } from "@/lib/biz/recruit-actions";
import { useSave } from "@/components/biz/safety/useSave";

const btn = "inline-flex min-h-11 items-center gap-2 rounded-full border border-edge bg-card px-4 text-sm font-semibold hover:border-brand disabled:opacity-60";

export function MyApplicationControls({ status, expired, companies, onEdit }: { status: "open" | "paused" | "hired"; expired: boolean; companies: { id: string; name: string }[]; onEdit?: string }) {
  const { pending, err, run } = useSave();
  const router = useRouter();
  const [found, setFound] = useState(false);
  const [where, setWhere] = useState(companies[0]?.id ?? "elsewhere");
  const [sure, setSure] = useState(false);
  const live = status === "open" && !expired;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {onEdit && <a href={onEdit} className={btn}><Pencil size={16} aria-hidden />Change my application</a>}
        {live && <button type="button" className={btn} disabled={pending} onClick={() => run(() => setApplicationLive(false))}><EyeOff size={16} aria-hidden />Hide it for now</button>}
        {!live && <button type="button" className={`${btn} border-brand bg-brand text-white`} disabled={pending} onClick={() => run(() => setApplicationLive(true))}><RotateCw size={16} aria-hidden />{status === "hired" ? "I'm looking again" : "Put it back up for 90 days"}</button>}
        {status !== "hired" && <button type="button" className={btn} disabled={pending} onClick={() => setFound((x) => !x)} aria-expanded={found}><PartyPopper size={16} aria-hidden />I&apos;ve found work</button>}
      </div>
      {found && status !== "hired" && (
        <form className="rounded-2xl border border-edge p-3" onSubmit={(e) => { e.preventDefault(); run(() => foundWork(where), () => setFound(false)); }}>
          <label htmlFor="found-where" className="block text-sm font-semibold">Brilliant! Who with?</label>
          <p className="text-xs text-mute">This takes your application off the feed. The other companies you were talking to are told, so nobody chases you.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <select id="found-where" value={where} onChange={(e) => setWhere(e.target.value)} className="min-h-11 min-w-0 flex-1 rounded-xl border border-edge bg-card px-3 text-base">
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value="elsewhere">Somewhere else</option>
            </select>
            <button type="submit" disabled={pending} className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 text-sm font-semibold text-white disabled:opacity-60">Confirm</button>
          </div>
        </form>
      )}
      <div className="border-t border-edge/70 pt-3">
        {!sure ? (
          <button type="button" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-bad underline-offset-2 hover:underline" onClick={() => setSure(true)}><Trash2 size={16} aria-hidden />Delete my application and messages</button>
        ) : (
          <div className="rounded-2xl bg-bad-tint p-3 text-sm">
            <p className="font-semibold text-bad">Delete everything? Your application and every message with companies go for good.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" disabled={pending} className="inline-flex min-h-11 items-center rounded-full bg-[color:var(--color-bad)] px-5 font-semibold text-white disabled:opacity-60" onClick={() => run(() => deleteApplication(), () => router.push("/careers"))}>Yes, delete it all</button>
              <button type="button" className={btn} onClick={() => setSure(false)}>Keep it</button>
            </div>
          </div>
        )}
      </div>
      {err && <p role="alert" className="text-sm font-medium text-bad">{err}</p>}
    </div>
  );
}
