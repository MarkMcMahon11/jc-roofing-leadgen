// A homeowner's request at a glance: each step lit up as it happens, with the time it happened.
import type { ProjectStep } from "@/lib/biz/hometrack";

const at = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

export function ProjectBar({ steps, stopped }: { steps: ProjectStep[]; stopped?: string }) {
  return (
    <div aria-label="Progress">
      <ol className={`grid grid-cols-3 gap-x-1 gap-y-2 text-[10px] font-semibold sm:gap-y-0 sm:text-xs ${steps.length > 5 ? "min-[400px]:grid-cols-6" : "min-[400px]:grid-cols-5"}`}>
        {steps.map((s) => (
          <li key={s.label} className="min-w-0" aria-current={s.now ? "step" : undefined}>
            <div className="h-2 overflow-hidden rounded-full bg-slate-200">
              <div className={`h-2 rounded-full ${s.now && !stopped ? "animate-pulse" : ""}`} style={{ width: s.done ? "100%" : s.now && !stopped ? "35%" : "0%", background: s.done ? "var(--color-brand)" : "#f59e0b" }} />
            </div>
            <div className={`mt-1 leading-tight ${s.done ? "text-ink" : s.now ? "text-warn" : "text-mute"}`}>{s.label}</div>
            {s.done && s.at && <div className="tabular text-[10px] font-normal text-mute">{at(s.at)}</div>}
          </li>
        ))}
      </ol>
      {stopped && <p className="mt-1 text-xs font-semibold text-bad">{stopped}</p>}
    </div>
  );
}
