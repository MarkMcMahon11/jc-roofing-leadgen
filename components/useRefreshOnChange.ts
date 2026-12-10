"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-render the page from the server only when the data has changed (checked every `ms` while the tab is visible and `on`). */
export function useRefreshOnChange(ms: number, on = true) {
  const router = useRouter();
  useEffect(() => {
    if (!on) return;
    let last: string | null = null;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const { rev } = await fetch("/api/rev", { cache: "no-store" }).then((r) => r.json());
        if (last !== null && rev !== last) router.refresh();
        last = rev;
      } catch { /* offline — try again next time */ }
    };
    void check();
    const i = setInterval(check, ms);
    const back = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", back);
    return () => { clearInterval(i); document.removeEventListener("visibilitychange", back); };
  }, [ms, on, router]);
}
