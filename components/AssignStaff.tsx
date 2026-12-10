"use client";
// Supplier order: who's picking it and who's driving it. Manager / counter can assign; everyone sees the names.
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { assignOrderStaff } from "@/lib/actions";

type P = { id: string; name: string; role: string };
export function AssignStaff({ orderId, pickerId, driverId, pickers, drivers, canAssign, delivery }: { orderId: string; pickerId?: string; driverId?: string; pickers: P[]; drivers: P[]; canAssign: boolean; delivery: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (kind: "picker" | "driver", userId: string) => start(async () => {
    const r = await assignOrderStaff(orderId, kind, userId);
    window.dispatchEvent(new CustomEvent("rl-toast", { detail: r.ok ? (userId ? "✓ Assigned — they've been told." : "Unassigned.") : r.error }));
    router.refresh();
  });
  const name = (list: P[], id?: string) => list.find((p) => p.id === id)?.name;
  const row = (kind: "picker" | "driver", icon: string, label: string, list: P[], value?: string) => (
    <div className="flex min-w-0 flex-1 basis-52 items-center gap-2">
      <span aria-hidden className="text-xl">{icon}</span>
      <div className="min-w-0 flex-1">
        <span className="block text-xs font-semibold uppercase tracking-wide text-mute">{label}</span>
        {canAssign ? (
          <select value={value ?? ""} disabled={pending} onChange={(e) => set(kind, e.target.value)} aria-label={label} className="mt-0.5 min-h-10 w-full rounded-lg border border-edge bg-card px-2 font-semibold">
            <option value="">Nobody yet — anyone can</option>
            {list.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.role}</option>)}
          </select>
        ) : <b className="block truncate">{name(list, value) ?? "Nobody yet"}</b>}
      </div>
    </div>
  );
  return (
    <div className="flex flex-wrap gap-3 rounded-xl border border-edge bg-card p-3" aria-label="Staff on this order" {...(canAssign && (!pickerId || (delivery && !driverId)) ? { "data-guide": `Name who's ${!pickerId ? "picking" : "driving"} this order so they get it on their phone`, "data-guide-p": "1" } : {})}>
      {row("picker", "👷", "Picking", pickers, pickerId)}
      {delivery && row("driver", "🚚", "Driver", drivers, driverId)}
    </div>
  );
}
