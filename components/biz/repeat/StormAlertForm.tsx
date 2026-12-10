"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { sendStormAlert } from "@/lib/biz/repeat-actions";
import { btnPrimary, input, label } from "@/components/ui";

/** Pick towns, check the wording, queue one text per past customer. */
export function StormAlertForm({ towns, defaultTowns, defaultBody, company }: { towns: { town: string; reachable: number }[]; defaultTowns: string[]; defaultBody: string; company: string }) {
  const [all, setAll] = useState(defaultTowns.length === 0);
  const [picked, setPicked] = useState<string[]>(defaultTowns);
  const [body, setBody] = useState(defaultBody);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const count = useMemo(() => towns.filter((t) => all || picked.includes(t.town)).reduce((s, t) => s + t.reachable, 0), [towns, all, picked]);
  const toggle = (t: string) => setPicked((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]));

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg(null);
        if (!window.confirm(`Queue a storm alert to about ${count} past customer${count === 1 ? "" : "s"}?`)) return;
        start(async () => {
          const r = await sendStormAlert({ towns: all ? "all" : picked, body });
          if (!r.ok) return setMsg({ ok: false, text: r.error });
          const [sent, skipped] = (r.id ?? "0|0").split("|").map(Number);
          setMsg({ ok: true, text: `Queued ${sent} text${sent === 1 ? "" : "s"}${skipped ? ` (${skipped} skipped: opted out, no number, or already alerted)` : ""}. See Messages.` });
          router.refresh();
        });
      }}
    >
      <fieldset className="min-w-0">
        <legend className={label}>Which towns?</legend>
        <div className="flex flex-wrap gap-2">
          <label className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full px-3 text-sm ring-1 ${all ? "bg-ink text-white ring-ink" : "bg-white ring-edge"}`}>
            <input type="checkbox" className="size-4" checked={all} onChange={(e) => setAll(e.target.checked)} /> All towns
          </label>
          {!all && towns.map((t) => (
            <label key={t.town} className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full px-3 text-sm ring-1 ${picked.includes(t.town) ? "bg-brand-tint ring-brand" : "bg-white ring-edge"}`}>
              <input type="checkbox" className="size-4" checked={picked.includes(t.town)} onChange={() => toggle(t.town)} /> {t.town} <span className="text-mute">({t.reachable})</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="storm-body" className={label}>Message</label>
        <textarea id="storm-body" className={`${input} min-h-24 py-2`} maxLength={320} value={body} onChange={(e) => setBody(e.target.value)} />
        <p className="mt-1 text-xs text-mute">{body.trim().length}/320 · Each text reads: <i>“Hi Mrs Bell, {body.trim() || "…"} – {company}”</i></p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={btnPrimary} disabled={pending || count === 0 || (!all && !picked.length)}>{pending ? "Queuing…" : `Send to ${count} customer${count === 1 ? "" : "s"}`}</button>
        {msg && <span role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</span>}
      </div>
    </form>
  );
}
