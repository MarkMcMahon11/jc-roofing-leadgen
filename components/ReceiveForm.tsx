"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { receivePo } from "@/lib/actions";
import { btnPrimary, field } from "./ui";

export function ReceiveForm({ id, lines }: { id: string; lines: { name: string; qty: number }[] }) {
  const [q, setQ] = useState(lines.map((l) => String(l.qty)));
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="space-y-2">
      {lines.map((l, i) => (
        <div key={i} className="flex items-center justify-between gap-3 text-sm">
          <span className="min-w-0 flex-1">{l.name} <span className="text-mute">(ordered {l.qty})</span></span>
          <input aria-label={`Received ${l.name}`} inputMode="numeric" className={`${field("w-28")} text-right`} value={q[i]} onChange={(e) => setQ(q.map((x, j) => (j === i ? e.target.value.replace(/\D/g, "") : x)))} />
        </div>
      ))}
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
      <button className={btnPrimary} disabled={pending} onClick={() => start(async () => { const r = await receivePo(id, q.map(Number)); if (!r.ok) setErr(r.error); else router.refresh(); })}>Booked in</button>
    </div>
  );
}
