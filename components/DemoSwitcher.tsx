import Link from "next/link";
import { openCompany, openCustomer, switchDemo } from "@/lib/actions";
import { currentDemo, DEMO_IDS, DEMO_LABEL } from "@/lib/demo";
import { DemoChip } from "./DemoChip";

// Demo 1 is just Healeys, Cairn Campbell and their customer; Demo 2 is the whole network with the system owner.
const JUMPS = {
  "1": [
    { id: "healeys", label: "Healeys · supplier" },
    { id: "cairn", label: "Cairn Campbell · roofer" },
  ],
  "2": [
    { id: "rooflink", label: "System owner" },
    { id: "healeys", label: "Healeys · supplier" },
    { id: "cairn", label: "Cairn Campbell · roofer" },
  ],
} as const;

/** Demo only: back to the main page, switch demo, or jump straight into any side of the system without signing in. */
export async function DemoSwitcher({ current }: { current?: string }) {
  const demo = await currentDemo();
  const chip = (on: boolean) => `inline-flex min-h-10 items-center rounded-full px-3 text-xs font-semibold ring-1 transition ${on ? "" : "bg-card text-ink ring-amber-300/70 hover:bg-amber-100"}`;
  const onStyle = { background: "#fcd34d", color: "#3b2400", boxShadow: "inset 0 0 0 1px #f59e0b" }; // fixed colours: readable in dark mode too
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Link href="/" className="inline-flex min-h-10 items-center gap-1 rounded-full bg-amber-900 px-3 text-xs font-bold text-amber-50 hover:bg-amber-800">← Main page</Link>
      <span className="flex items-center gap-1 rounded-full bg-amber-100/80 p-0.5 ring-1 ring-amber-300/70" role="group" aria-label="Which demo">
        {DEMO_IDS.map((d) => (
          <form key={d} action={switchDemo.bind(null, d, current !== "home" && current !== "careers")} title={DEMO_LABEL[d].blurb}>
            <DemoChip label={DEMO_LABEL[d].name} on={demo === d} />
          </form>
        ))}
      </span>
      <span className="text-xs font-medium">Jump to:</span>
      {JUMPS[demo].map((j) => (
        <form key={j.id} action={openCompany.bind(null, j.id)}>
          <DemoChip label={j.label} on={current === j.id} />
        </form>
      ))}
      {demo === "1" ? (
        <form action={openCustomer}>
          <DemoChip label="Customer" on={current === "home"} />
        </form>
      ) : (
        <Link href="/find" className={chip(current === "home")} style={current === "home" ? onStyle : undefined} aria-current={current === "home" ? "page" : undefined}>Homeowner view</Link>
      )}
    </span>
  );
}
