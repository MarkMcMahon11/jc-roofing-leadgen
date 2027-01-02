import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/store";
import { findJobByPlanToken, homeownerSteps, HOME_SAFETY, houseForJob, planFor, planStages, solarKw } from "@/lib/biz/actionplan";
import { requestOfJob } from "@/lib/biz/marketplace";
import { PlanPlayer } from "@/components/roof3d/PlanPlayer";
import { panelsFor } from "@/lib/roof3d";
import { companyName } from "@/lib/biz/common";
import { dateOnly } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "The plan for your home", robots: { index: false, follow: false }, referrer: "no-referrer" };
const plural = (n: number, u: string) => (!u ? "" : n === 1 || u === "m" || u.endsWith("s") || u === "kg" ? u : `${u}s`);

/** The customer's view of the action plan: no login (the link is the key), no prices, no parts list. */
export default async function HomePlan({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const job = findJobByPlanToken(db, token);
  if (!job || job.status === "cancelled") notFound();
  const org = db.orgs.find((o) => o.id === job.rooferId);
  if (!org) notFound();
  const plan = planFor(db, job);
  const steps = homeownerSteps(job, plan);
  const sc = plan.scaffold?.summary;
  const crew = job.crewIds.map((w) => db.workers.find((x) => x.id === w)?.name.split(" ")[0]).filter(Boolean);
  const name = companyName(org);
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <header className="mb-5 rounded-2xl p-5 text-white" style={{ background: org.color }}>
        <p className="text-sm font-semibold opacity-90">{name}</p>
        <h1 className="mt-1 text-2xl font-bold">The plan for your home</h1>
        <p className="mt-1">{job.title} · {job.address}</p>
        <p className="mt-2 text-sm">{job.startDate ? <>Starting <b>{dateOnly(job.startDate)}</b>{job.days > 1 ? `, about ${job.days} days` : ""}</> : "Start date to be confirmed"}{crew.length ? ` · Your crew: ${crew.join(", ")}` : ""}</p>
      </header>

      {(() => {
        const req = requestOfJob(db, job);
        const house = houseForJob(job, req?.house);
        const kw = job.type === "solar" ? solarKw(job, `${req?.description ?? ""} ${req?.estimate?.details ?? ""}`) : null; // unknown: 4 kW is only drawn, not listed
        return house ? <div className="mb-5"><PlanPlayer spec={house} brand={org.short} panels={job.type === "solar" ? panelsFor(kw ?? 4) : undefined} info={planStages(job, plan, "home", kw)} audience="home" /></div> : null;
      })()}

      <section aria-labelledby="hp-steps" className="surface mb-5 p-5">
        <h2 id="hp-steps" className="mb-3 text-lg font-bold">What happens, step by step</h2>
        <ol className="space-y-3">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: org.color }} aria-hidden>{i + 1}</span>
              <div><h3 className="font-semibold">{s.title}</h3><p className="text-sm text-mute">{s.text}</p></div>
            </li>
          ))}
        </ol>
      </section>

      {sc && (
        <section aria-labelledby="hp-sc" className="surface mb-5 p-5">
          <h2 id="hp-sc" className="mb-2 text-lg font-bold">The scaffold</h2>
          <ul className="grid gap-1 text-sm">
            <li>Round {sc.runs.length > 2 ? "the front, back and open ends" : "the front and back"} of the house: {sc.runs.join(", ")}</li>
            <li>Working platform at {sc.platform} m, just under your gutter, with guard rails and brick guards</li>
            {job.scaffoldPlan?.pavement && <li>It stands on the pavement: {name} arranges the council permit, barriers and lights</li>}
            <li>Inspected and tagged before anyone works on it, and at least every 7 days while it&apos;s up</li>
          </ul>
        </section>
      )}

      {plan.materials.length > 0 && (
        <section aria-labelledby="hp-mat" className="surface mb-5 p-5">
          <h2 id="hp-mat" className="mb-2 text-lg font-bold">What&apos;s going on your roof</h2>
          <ul className="divide-y divide-edge text-sm">
            {plan.materials.map((m) => <li key={m.name} className="flex gap-3 py-1.5"><b className="w-24 shrink-0 tabular">{m.qty.toLocaleString("en-GB")} {plural(m.qty, m.unit)}</b><span>{m.name}</span></li>)}
          </ul>
        </section>
      )}

      <section aria-labelledby="hp-safe" className="surface mb-5 p-5">
        <h2 id="hp-safe" className="mb-2 text-lg font-bold">Keeping your household safe</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">{HOME_SAFETY.map((s) => <li key={s}>{s}</li>)}</ul>
      </section>
      <p className="text-center text-sm text-mute">Questions? Call {name} on <a href={`tel:${org.phone.replace(/\s/g, "")}`} className="font-semibold text-brand underline">{org.phone}</a>.</p>
    </main>
  );
}
