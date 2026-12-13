"use client";
// A post's buttons: Useful (one per company), Report, and for the poster (or the network) End deal / Take down.
import { useState } from "react";
import { Flag, ThumbsUp } from "lucide-react";
import { endDeal, removePost, reportPost, toggleUseful } from "@/lib/biz/post-actions";
import { useSave } from "@/components/biz/safety/useSave";

const ghost = "inline-flex min-h-11 items-center gap-1.5 rounded-full border border-edge bg-card px-4 text-sm font-semibold hover:border-brand disabled:opacity-60";

export function PostActions({ id, useful, usefulOn, own, manage, dealLive, network }: {
  id: string; useful: number; usefulOn: boolean; own: boolean; manage: boolean; dealLive: boolean; network: boolean; // network: the platform is looking
}) {
  const { pending, err, run } = useSave();
  const [open, setOpen] = useState<"" | "report" | "remove">("");
  const [why, setWhy] = useState("");
  const [done, setDone] = useState("");
  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-2">
        {own || network ? (
          <span className="mr-auto inline-flex items-center gap-1.5 text-sm text-mute"><ThumbsUp size={15} aria-hidden />{useful ? `${useful} compan${useful === 1 ? "y" : "ies"} found this useful` : "No one's marked it useful yet"}</span>
        ) : (
          <button type="button" disabled={pending} aria-pressed={usefulOn} onClick={() => run(() => toggleUseful(id))}
            className={`mr-auto inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition disabled:opacity-60 ${usefulOn ? "bg-brand text-white" : "border border-edge bg-card hover:border-brand"}`}>
            <ThumbsUp size={16} aria-hidden fill={usefulOn ? "currentColor" : "none"} />Useful{useful ? ` · ${useful}` : ""}
          </button>
        )}
        {manage && dealLive && <button type="button" className={ghost} disabled={pending} onClick={() => { if (confirm("End this deal today? Orders already placed keep the discount.")) run(() => endDeal(id)); }}>End deal now</button>}
        {manage && <button type="button" className={`${ghost} text-bad`} disabled={pending} onClick={() => (network && !own ? setOpen(open === "remove" ? "" : "remove") : confirm("Take this post down?") && run(() => removePost(id)))}>Take down</button>}
        {!own && !network && <button type="button" className="inline-flex min-h-11 items-center gap-1 px-2 text-xs font-semibold text-mute hover:text-bad" aria-expanded={open === "report"} onClick={() => setOpen(open === "report" ? "" : "report")}><Flag size={14} aria-hidden />Report</button>}
      </div>
      {open && (
        <form className="mt-2 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); const was = open; run(() => (was === "report" ? reportPost(id, why) : removePost(id, why)), () => { setOpen(""); setWhy(""); if (was === "report") setDone("Thanks. The network team will take a look. The company isn't told who reported it."); }); }}>
          <label htmlFor={`why-${id}`} className="sr-only">{open === "report" ? "What's wrong with it?" : "Why is it coming down?"}</label>
          <input id={`why-${id}`} value={why} onChange={(e) => setWhy(e.target.value)} maxLength={200} placeholder={open === "report" ? "What's wrong with it? e.g. not roofing, misleading price" : "Why it's coming down (the poster is told)"} className="min-h-11 min-w-0 flex-1 rounded-xl border border-edge bg-card px-3 text-base" />
          <button type="submit" disabled={pending || why.trim().length < 3} className="inline-flex min-h-11 items-center rounded-full bg-[color:var(--color-bad)] px-4 text-sm font-semibold text-white disabled:opacity-50">{open === "report" ? "Report to the network" : "Take it down"}</button>
        </form>
      )}
      {done && !open && <p role="status" className="mt-2 rounded-lg bg-brand-tint px-3 py-2 text-sm text-brand">{done}</p>}
      {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
    </div>
  );
}
