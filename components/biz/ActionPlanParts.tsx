// The printable sections of an action plan, shared by the crew's page and the office's.
import type { ActionPlan } from "@/lib/biz/actionplan";
import type { PartGroup } from "@/lib/biz/scaffold";

const GROUPS: PartGroup[] = ["Tubes", "Fittings", "Boards", "Base", "Access", "Safety", "Pavement"];
const plural = (n: number, u: string) => (!u ? "" : n === 1 || u === "m" || u.endsWith("s") || u === "kg" ? u : `${u}s`);
const H = ({ children }: { children: React.ReactNode }) => <h2 className="mb-2 mt-6 break-after-avoid text-lg font-bold first:mt-0">{children}</h2>;

export function PlanSections({ plan }: { plan: ActionPlan }) {
  const sc = plan.scaffold;
  return (
    <>
      <H>1. Order of work</H>
      <ol className="list-decimal space-y-1.5 pl-5 text-sm">{plan.steps.map((s) => <li key={s}>{s}</li>)}</ol>

      {sc && (
        <>
          <H>2. Scaffold: parts list</H>
          <p className="mb-2 text-sm">{sc.summary.uprights} uprights · {sc.summary.bays} bays · {sc.summary.lifts} lift{sc.summary.lifts === 1 ? "" : "s"} · working platform at <b>{sc.summary.platform} m</b>{sc.summary.gableLifts ? ` · ${sc.summary.gableLifts} gable lift${sc.summary.gableLifts === 1 ? "" : "s"}` : ""} · runs: {sc.summary.runs.join(", ")}</p>
          <table className="w-full border-collapse text-sm">
            <thead><tr className="border-b border-edge text-left text-xs uppercase text-mute"><th className="py-1.5 pr-2">✓</th><th className="py-1.5 pr-3">Qty</th><th className="py-1.5 pr-3">Part</th><th className="py-1.5">What it&apos;s for</th></tr></thead>
            {GROUPS.map((g) => { const ps = sc.parts.filter((p) => p.group === g); return ps.length ? (
              <tbody key={g} className="break-inside-avoid">
                <tr><th colSpan={4} className="pt-3 text-left text-xs font-bold uppercase tracking-wide text-mute">{g}</th></tr>
                {ps.map((p) => <tr key={p.name} className="border-b border-edge align-top"><td className="py-1.5 pr-2"><span className="inline-block size-4 rounded border border-slate-400" aria-hidden /></td><td className="whitespace-nowrap py-1.5 pr-3 font-semibold tabular">{p.qty.toLocaleString("en-GB")} {plural(p.qty, p.unit)}</td><td className="py-1.5 pr-3">{p.name}</td><td className="py-1.5 text-mute">{p.why}</td></tr>)}
              </tbody>) : null; })}
          </table>
          <p className="mt-2 text-xs text-mute">An estimate to prepare and check against. The scaffold company&apos;s design is the final word.</p>
          <H>3. Scaffold: build steps</H>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm">{sc.steps.map((s) => <li key={s}>{s}</li>)}</ol>
        </>
      )}

      {plan.materials.length > 0 && (
        <>
          <H>{sc ? "4" : "2"}. Roof materials</H>
          <table className="w-full border-collapse text-sm">
            <thead><tr className="border-b border-edge text-left text-xs uppercase text-mute"><th className="py-1.5 pr-2">✓</th><th className="py-1.5 pr-3">Qty</th><th className="py-1.5 pr-3">Item</th><th className="py-1.5">How it was worked out</th></tr></thead>
            <tbody>{plan.materials.map((m) => <tr key={m.name} className="border-b border-edge align-top"><td className="py-1.5 pr-2"><span className="inline-block size-4 rounded border border-slate-400" aria-hidden /></td><td className="whitespace-nowrap py-1.5 pr-3 font-semibold tabular">{m.qty.toLocaleString("en-GB")} {plural(m.qty, m.unit)}</td><td className="py-1.5 pr-3">{m.name}</td><td className="py-1.5 text-mute">{m.why}</td></tr>)}</tbody>
          </table>
        </>
      )}

      <H>{[true, !!sc, !!sc, plan.materials.length > 0].filter(Boolean).length + 1}. Safety rules</H>
      <ul className="list-disc space-y-1.5 pl-5 text-sm">{plan.safety.map((s) => <li key={s}>{s}</li>)}</ul>
    </>
  );
}
