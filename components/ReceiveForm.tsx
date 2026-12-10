"use client";
// Lorry from the manufacturer arrived: count what came off, then whoever's receiving it at the yard signs for it.
import { useState } from "react";
import { receivePo } from "@/lib/actions";
import { field } from "./ui";
import { SignoffButton } from "./SignoffSheet";

export function ReceiveForm({ id, vendor, haulier, myName, yard, lines }: { id: string; vendor: string; haulier?: string; myName: string; yard: string; lines: { name: string; qty: number }[] }) {
  const [q, setQ] = useState(lines.map((l) => String(l.qty)));
  const counts = q.map(Number);
  return (
    <div className="space-y-2">
      {lines.map((l, i) => (
        <div key={i} className="flex items-center justify-between gap-3 text-sm">
          <span className="min-w-0 flex-1">{l.name} <span className="text-mute">(ordered {l.qty})</span></span>
          <input aria-label={`Received ${l.name}`} inputMode="numeric" className={`${field("w-28")} text-right`} value={q[i]} onChange={(e) => setQ(q.map((x, j) => (j === i ? e.target.value.replace(/\D/g, "") : x)))} />
        </div>
      ))}
      <SignoffButton
        label={<>✍️ Booked in — sign for it</>}
        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-brand px-4 text-sm font-bold text-white"
        extra={() => (q.some((x) => x === "") ? "Enter a count for every line (0 if none came)." : null)}
        submit={(v) => receivePo(id, counts, v)}
        config={{
          title: `Sign for ${id} from ${vendor}`, intro: "Whoever's receiving the lorry at the yard signs for it.",
          facts: [["Purchase order", id], ["From", vendor], ...(haulier ? [["Haulier", haulier] as [string, string]] : [])],
          items: lines.map((l, i) => `${q[i] || 0} of ${l.qty} × ${l.name}`),
          fromLabel: "Delivered by (lorry driver)", nameLabel: "Who's receiving it?", defaultName: myName, rolePlaceholder: `e.g. Yard, ${yard}`,
          conditionLabel: "Did it all arrive in good condition?", badPlaceholder: "e.g. 1 pallet of tiles damaged — 12 broken",
          submitLabel: "Book it in", done: "✓ Booked in and signed for — stock is updated.",
        }}
      />
    </div>
  );
}
