import Link from "next/link";
import { openCompany } from "@/lib/actions";
import { DemoChip } from "./DemoChip";

const JUMPS = [
  { id: "rooflink", label: "System owner" },
  { id: "healeys", label: "Healeys · supplier" },
  { id: "jc", label: "JC Roofing · roofer" },
] as const;

/** Demo only: back to the main page, or jump straight into any side of the system without signing in. */
export function DemoSwitcher({ current }: { current?: string }) {
  const chip = (on: boolean) => `inline-flex min-h-10 items-center rounded-full px-3 text-xs font-semibold ring-1 transition ${on ? "" : "bg-card text-ink ring-amber-300/70 hover:bg-amber-100"}`;
  const onStyle = { background: "#fcd34d", color: "#3b2400", boxShadow: "inset 0 0 0 1px #f59e0b" }; // fixed colours: readable in dark mode too
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Link href="/" className="inline-flex min-h-10 items-center gap-1 rounded-full bg-amber-900 px-3 text-xs font-bold text-amber-50 hover:bg-amber-800">← Main page</Link>
      <span className="text-xs font-medium">Jump to:</span>
      {JUMPS.map((j) => (
        <form key={j.id} action={openCompany.bind(null, j.id)}>
          <DemoChip label={j.label} on={current === j.id} />
        </form>
      ))}
      <Link href="/find" className={chip(current === "home")} style={current === "home" ? onStyle : undefined} aria-current={current === "home" ? "page" : undefined}>Homeowner view</Link>
    </span>
  );
}
