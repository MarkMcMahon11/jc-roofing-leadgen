import Link from "next/link";
import { Card } from "../ui";

export type Alert = { text: string; href: string; level: "info" | "action" | "warning" };

/** The "needs attention today" list on a roofing company's dashboard, from every feature. */
export function Alerts({ alerts }: { alerts: Alert[] }) {
  if (!alerts.length) return null;
  const order = { warning: 0, action: 1, info: 2 } as const;
  const sorted = [...alerts].sort((a, b) => order[a.level] - order[b.level]);
  return (
    <Card title={`Needs attention (${alerts.length})`} className="mb-5">
      <ul className="-mx-4 divide-y divide-edge">
        {sorted.slice(0, 12).map((a, i) => (
          <li key={i}>
            <Link href={a.href} className="flex min-h-11 items-center gap-3 px-4 py-2 text-sm hover:bg-slate-50">
              <span className={`size-2.5 shrink-0 rounded-full ${a.level === "warning" ? "bg-bad" : a.level === "action" ? "bg-amber-500" : "bg-slate-400"}`} />
              <span className="min-w-0 flex-1">{a.text}</span>
              <span className="text-brand">→</span>
            </Link>
          </li>
        ))}
      </ul>
      {sorted.length > 12 && <p className="mt-2 text-xs text-mute">+{sorted.length - 12} more</p>}
    </Card>
  );
}
