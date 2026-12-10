"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setCrew } from "@/lib/biz/assign-actions";
import { btnPrimary } from "../ui";

type W = { id: string; name: string; trade: string; kind: string; clash?: string; hasAccount: boolean };

export function CrewPicker({ jobId, workers, current }: { jobId: string; workers: W[]; current: string[] }) {
  const [sel, setSel] = useState<string[]>(current);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const changed = sel.length !== current.length || sel.some((s) => !current.includes(s));
  return (
    <div>
      <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {workers.map((w) => {
          const on = sel.includes(w.id);
          return (
            <li key={w.id}>
              <label className={`flex min-h-11 cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm ${on ? "border-brand bg-brand-tint" : "border-edge"}`}>
                <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--color-brand)]" checked={on} onChange={(e) => setSel(e.target.checked ? [...sel, w.id] : sel.filter((x) => x !== w.id))} />
                <span className="min-w-0">
                  <span className="block font-medium">{w.name} <span className="font-normal text-mute">· {w.trade}{w.kind === "subcontractor" ? " (subby)" : ""}</span></span>
                  {w.clash && <span className="block text-xs font-medium text-warn">Already on {w.clash}</span>}
                  {!w.hasAccount && <span className="block text-xs text-mute">No app account yet — WhatsApp only</span>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button className={btnPrimary} disabled={pending || !changed} onClick={() => start(async () => {
          setMsg(null);
          const r = await setCrew(jobId, sel);
          setMsg(r.ok ? { ok: true, t: r.id ?? "Saved" } : { ok: false, t: r.error });
          if (r.ok) router.refresh();
        })}>{pending ? "Saving…" : "Save crew & notify"}</button>
        {msg && <span role="status" className={`text-sm ${msg.ok ? "text-good" : "text-bad"}`}>{msg.t}</span>}
      </div>
    </div>
  );
}
