"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supplierReply } from "@/lib/biz/outside-actions";
import { btnGhost, btnPrimary, input, label } from "@/components/ui";

type Current = { action: "confirm" | "decline"; date?: string; note?: string };

/** The supplier's one-tap answer: "We'll deliver on…" (date) or "We can't do this" (with a reason). They can change it later. */
export function SupplyReply({ token, deliverBy, today, current }: { token: string; deliverBy: string; today: string; current?: Current }) {
  const [mode, setMode] = useState<"confirm" | "decline" | null>(current ? null : "confirm");
  const [date, setDate] = useState(current?.date ?? (deliverBy >= today ? deliverBy : today));
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const go = (action: "confirm" | "decline") => start(async () => {
    setErr("");
    const r = await supplierReply(token, { action, date: action === "confirm" ? date : undefined, note: note.trim() || undefined });
    if (!r.ok) setErr(r.error);
    else { setMode(null); router.refresh(); }
  });
  const nice = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return (
    <div className="space-y-3">
      {current && (
        <p role="status" className={`rounded-xl p-3 text-sm font-medium ${current.action === "confirm" ? "bg-good-tint text-good" : "bg-bad-tint text-bad"}`}>
          {current.action === "confirm" ? `✓ You've confirmed delivery on ${nice(current.date!)}.` : "You've told them you can't supply this."}{current.note ? ` “${current.note}”` : ""} They&apos;ve been told.
        </p>
      )}
      {mode === null ? (
        <button type="button" className={btnGhost} onClick={() => setMode("confirm")}>Change my answer</button>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Your answer">
            <button type="button" role="radio" aria-checked={mode === "confirm"} className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${mode === "confirm" ? "border-brand bg-brand text-white" : "border-edge bg-card"}`} onClick={() => setMode("confirm")}>We can deliver</button>
            <button type="button" role="radio" aria-checked={mode === "decline"} className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${mode === "decline" ? "border-bad bg-bad text-white" : "border-edge bg-card"}`} onClick={() => setMode("decline")}>We can&apos;t do this</button>
          </div>
          {mode === "confirm" && (
            <div>
              <label className={label} htmlFor="sr-date">Delivery date</label>
              <input id="sr-date" type="date" className={input} value={date} min={today} onChange={(e) => setDate(e.target.value)} />
              {date > deliverBy && <p className="mt-1 text-sm text-warn">That&apos;s later than they asked for ({nice(deliverBy)}). They&apos;ll be told.</p>}
            </div>
          )}
          <div>
            <label className={label} htmlFor="sr-note">{mode === "decline" ? "Why not? (e.g. out of stock until the 20th)" : "Anything they should know? (optional)"}</label>
            <textarea id="sr-note" className={`${input} min-h-20 py-2`} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <button type="button" className={`${btnPrimary} w-full`} disabled={pending} onClick={() => go(mode)}>{pending ? "Sending…" : mode === "confirm" ? "Confirm delivery date" : "Tell them we can't"}</button>
          {err && <p role="alert" className="text-sm text-bad">{err}</p>}
        </>
      )}
    </div>
  );
}
