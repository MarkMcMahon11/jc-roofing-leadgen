"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toggleTrusted } from "@/lib/actions";

export function TrustButton({ supplierId, trusted, canEdit, name }: { supplierId: string; trusted: boolean; canEdit: boolean; name: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!canEdit) return trusted ? <span className="text-xs font-semibold text-amber-700">★ Trusted</span> : null;
  return (
    <button type="button" disabled={pending} aria-pressed={trusted} title={trusted ? `Remove ${name} from trusted suppliers` : `Mark ${name} as a trusted supplier (you have an account there)`}
      onClick={() => start(async () => { const r = await toggleTrusted(supplierId); if (r.ok) router.refresh(); })}
      className={`inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-semibold ring-1 ${trusted ? "bg-amber-100 text-amber-800 ring-amber-300" : "bg-white text-mute ring-edge hover:bg-slate-50"}`}>
      {trusted ? "★ Trusted" : "☆ Trust"}
    </button>
  );
}
