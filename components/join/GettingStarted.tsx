import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import type { SetupStep } from "@/lib/biz/join";
import { hideSetup } from "@/lib/biz/join-actions";
import { ActButton } from "../ActButton";
import { btnGhost } from "../ui";

/** A new company's first steps on its owner's home screen, ticked off as they're done. Gone once all are done or hidden. */
export function GettingStarted({ steps, company }: { steps: SetupStep[]; company: string }) {
  const left = steps.filter((s) => !s.done).length;
  if (!left) return null;
  return (
    <section aria-labelledby="gs-h" className="surface mb-5 p-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="gs-h" className="text-lg font-bold">Welcome to the network: get {company} set up</h2>
          <p className="text-sm text-mute">{steps.length - left} of {steps.length} done. Each one takes a few minutes.</p>
        </div>
        <ActButton action={hideSetup} className={btnGhost} confirm="Hide this list? You can still do each step from the menu.">Hide this list</ActButton>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden><div className="h-full rounded-full bg-brand" style={{ width: `${((steps.length - left) / steps.length) * 100}%` }} /></div>
      <ol className="mt-4 grid gap-2">
        {steps.map((s) => (
          <li key={s.id}>
            {s.done ? (
              <span className="flex items-start gap-3 rounded-xl px-3 py-2.5 text-mute"><CheckCircle2 size={22} className="mt-0.5 shrink-0 text-good" aria-hidden /><span><s className="decoration-1">{s.label}</s><span className="sr-only"> (done)</span></span></span>
            ) : (
              <Link href={s.href} className="flex items-start gap-3 rounded-xl border border-edge px-3 py-2.5 hover:border-brand">
                <Circle size={22} className="mt-0.5 shrink-0 text-mute" aria-hidden />
                <span className="min-w-0 flex-1"><b className="block">{s.label}</b><span className="text-sm text-mute">{s.hint}</span></span>
                <span className="self-center font-semibold text-brand" aria-hidden>→</span>
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
