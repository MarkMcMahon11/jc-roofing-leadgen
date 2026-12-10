"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Result } from "@/lib/act";

/** Run a server action, show its error, refresh the page when it worked. */
export function useSave() {
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const router = useRouter();
  const run = (fn: () => Promise<Result>, onOk?: () => void) =>
    start(async () => {
      setErr("");
      const r = await fn();
      if (!r.ok) setErr(r.error);
      else {
        onOk?.();
        router.refresh();
      }
    });
  return { pending, err, run };
}
