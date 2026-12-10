"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Result } from "@/lib/actions";
import { btnPrimary } from "./ui";

/** A button that runs a server action and shows its error inline. */
export function ActButton({ action, children, className = btnPrimary, confirm, onDone }: { action: () => Promise<Result>; children: React.ReactNode; className?: string; confirm?: string; onDone?: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const router = useRouter();
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        className={className}
        disabled={pending}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          setErr("");
          start(async () => {
            const r = await action();
            if (!r.ok) setErr(r.error);
            else if (onDone) router.push(onDone);
            else router.refresh();
          });
        }}
      >
        {pending ? "Saving…" : children}
      </button>
      {err && <span role="alert" className="mt-1 text-sm text-bad">{err}</span>}
    </span>
  );
}
