import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { customerOf, workerName } from "@/lib/biz/common";
import { houseForJob, planFor, planLink, planStages, planState, solarKw } from "@/lib/biz/actionplan";
import { requestOfJob } from "@/lib/biz/marketplace";
import { PlanPlayer } from "@/components/roof3d/PlanPlayer";
import { panelsFor } from "@/lib/roof3d";
import { readActionPlan } from "@/lib/biz/actionplan-actions";
import { userName } from "@/lib/views";
import { dateOnly } from "@/lib/format";
import { ActButton } from "@/components/ActButton";
import { Badge } from "@/components/ui";
import { PrintButton } from "@/components/biz/photos/PrintButton";
import { PlanSections } from "@/components/biz/ActionPlanParts";

/** The job's action plan: for the crew to read on their phone or print, and for the office to check. */
export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, org, user } = await requireMe("roofer");
  const job = db.jobs.find((j) => j.id === id && j.rooferId === org.id);
  if (!job || job.status === "cancelled") notFound();
  const state = planState(job);
  if (state === "none" || (user.role === "crew" && state === "draft")) notFound(); // crew see it once it's approved
  const plan = planFor(db, job);
  const cust = customerOf(db, job);
  const mine = user.workerId && job.crewIds.includes(user.workerId) ? user.workerId : undefined;
  const read = mine ? job.plan?.read.find((r) => r.workerId === mine) : undefined;
  return (
    <article className="mx-auto max-w-4xl print:max-w-none">
      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/r/jobs/${job.id}`} className="inline-flex min-h-10 items-center text-sm text-brand">← {job.ref}</Link>
        <span className="flex-1" />
        <PrintButton>Print the plan</PrintButton>
      </div>
      <header className="mb-4 border-b border-edge pb-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-mute">{org.name} · Action plan</p>
        <h1 className="text-2xl font-bold">{job.ref} · {job.title}</h1>
        <p className="text-sm">{job.address}{job.address.toLowerCase().includes(job.town.toLowerCase()) ? "" : `, ${job.town}`}</p>
        <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
          <div><dt className="inline text-mute">Start: </dt><dd className="inline font-semibold">{job.startDate ? `${dateOnly(job.startDate)} · ${job.days} day${job.days === 1 ? "" : "s"}` : "Not booked yet"}</dd></div>
          <div><dt className="inline text-mute">Crew: </dt><dd className="inline">{job.crewIds.length ? job.crewIds.map((w) => workerName(db, w)).join(", ") : "Not assigned"}</dd></div>
          <div><dt className="inline text-mute">Customer: </dt><dd className="inline">{cust?.name}{cust?.phone ? ` · ${cust.phone}` : ""}</dd></div>
        </dl>
        <p className="mt-2 text-sm">
          {state === "approved" && job.plan ? <><Badge tone="green">Approved</Badge> by {userName(db, job.plan.approvedBy)} on {dateOnly(job.plan.approvedAt.slice(0, 10))}</> : state === "changed" ? <Badge tone="amber">Changed since it was approved: waiting for the owner to approve the update</Badge> : <Badge tone="blue">Draft: not sent yet</Badge>}
        </p>
      </header>

      {mine && state === "approved" && (
        <div className="mb-4 rounded-xl border border-brand/40 bg-brand-tint/40 p-3 print:hidden">
          {read ? <p className="text-sm font-semibold text-good">✓ You confirmed you&apos;ve read this plan ({dateOnly(read.at.slice(0, 10))}).</p>
            : <><p className="mb-2 text-sm">Read it all the way through, then confirm. The owner can see who has read it.</p><ActButton action={readActionPlan.bind(null, job.id)}>I&apos;ve read the action plan</ActButton></>}
        </div>
      )}

      {(() => {
        const req = requestOfJob(db, job);
        const house = houseForJob(job, req?.house);
        const kw = job.type === "solar" ? solarKw(job, `${req?.description ?? ""} ${req?.estimate?.details ?? ""}`) : null; // unknown: 4 kW is only drawn, not listed
        return house ? (
          <div className="mb-6 print:hidden">
            <PlanPlayer spec={house} brand={org.short} panels={job.type === "solar" ? panelsFor(kw ?? 4) : undefined} info={planStages(job, plan, "crew", kw)} audience="crew" />
            <p className="mt-1 text-xs text-mute">The whole job in 3D, stage by stage. Every list is also below, ready to print and tick off.</p>
          </div>) : null;
      })()}

      <PlanSections plan={plan} />

      {user.role !== "crew" && state === "approved" && (
        <p className="mt-6 text-sm text-mute print:hidden">The customer&apos;s version (no prices, no parts list): <a href={planLink(job)} className="font-semibold text-brand underline" target="_blank" rel="noreferrer">open it</a>.</p>
      )}
    </article>
  );
}
