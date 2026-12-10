"use client";
// The homeowner's live status line for their roofer: shows whichever phase is current and moves on by itself
// (e.g. to "On the way" when the crew sets off). New steps from the roofer arrive with the page's own refresh.
import { useEffect, useState } from "react";
import type { Phase } from "@/lib/biz/hometrack";

const TONE = { good: "text-good", warn: "text-warn", bad: "text-bad", mute: "text-mute" } as const;

export function RooferLiveStatus({ phases, serverNow }: { phases: Phase[]; serverNow: number }) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(t); }, []);
  const cur = [...phases].reverse().find((p) => p.from <= now) ?? phases[0];
  if (!cur) return null;
  return (
    <p className={`mt-0.5 inline-flex items-center gap-1.5 text-sm font-semibold ${TONE[cur.tone]}`} role="status" aria-live="polite">
      {cur.live && <span className="live-dot" aria-hidden />}
      <span aria-hidden>{cur.icon}</span>{cur.text}
    </p>
  );
}
