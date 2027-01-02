import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { canManage, customerOf, JOB_STATUS_LABEL, JOB_TYPE_LABEL, materialsCost, ordersForJob, workerName, seesMoney } from "@/lib/biz/common";
import { orderRow, userName } from "@/lib/views";
import { dateOnly, gbp, when } from "@/lib/format";
import { Badge, Card, btnGhost, btnPrimary } from "@/components/ui";
import { OrderList } from "@/components/OrderList";
import { ActButton } from "@/components/ActButton";
import { finishJob, setJobStatus } from "@/lib/biz/job-actions";
import { SignoffButton } from "@/components/SignoffSheet";
import { SignoffView } from "@/components/SignoffView";
import { JobMoney } from "@/components/biz/money/JobMoney";
import { JobSafety } from "@/components/biz/safety/JobSafety";
import { JobPhotos } from "@/components/biz/photos/JobPhotos";
import { JobProfit } from "@/components/biz/time/JobProfit";
import { JobWeather } from "@/components/biz/weather/JobWeather";
import { materialsPlan, networkCatalog, siteLines, siteStatus, suggestedPlan, withoutPrices } from "@/lib/biz/sitematerials";
import { MaterialsEditor } from "@/components/biz/MaterialsEditor";
import { RoofTakeoff } from "@/components/biz/RoofTakeoff";
import { defaultTakeoff, takeoffFromHouse } from "@/lib/biz/takeoff";
import { choicesForJob } from "@/lib/biz/homechoices";
import { HomeownerChoicesCard } from "@/components/biz/HomeownerChoicesCard";
import { RequestPhotos } from "@/components/home/RequestPhotos";
import { requestOfJob } from "@/lib/biz/marketplace";
import { CalloutPanel } from "@/components/biz/CalloutPanel";
import { RestockPanel } from "@/components/biz/RestockPanel";
import { SiteMaterialsTable } from "@/components/biz/SiteMaterials";
import { clock } from "@/lib/format";
import { ScaffoldCalc } from "@/components/biz/ScaffoldCalc";
import { defaultScaffold } from "@/lib/biz/scaffold";
import { planState } from "@/lib/biz/actionplan";
import { approveActionPlan } from "@/lib/biz/actionplan-actions";


const ROOF_JOBS = new Set(["reslate", "retile", "insurance"]); // jobs that cover a whole roof: the roof take-off applies
export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireMe("roofer");
  const { db, org, user } = me;
  const job = db.jobs.find((j) => j.id === id && j.rooferId === org.id);
  const fromReq = job ? requestOfJob(db, job) : undefined;
  const emergency = fromReq?.kind === "emergency";
  if (!job || (user.role === "crew" && job.status === "quoted" && !emergency)) notFound();
  const cust = customerOf(db, job);
  const orders = ordersForJob(db, job).map((o) => orderRow(db, o));
  const mgr = canManage(user.role);
  const found = siteStatus(db, org, job.id, clock());
  const cash = seesMoney(user.role); // money is the owner's only
  const site = found && !cash ? withoutPrices(found) : found;
  const siteList = siteLines(db, job);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/r/jobs" className="inline-flex min-h-10 items-center text-sm text-brand">← Jobs</Link>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold">{job.ref} · {job.title} <Badge tone={job.status === "complete" ? "teal" : job.status === "in_progress" ? "green" : "blue"}>{JOB_STATUS_LABEL[job.status]}</Badge></h1>
          <p className="text-mute">{cust?.name} · {job.address}</p>
        </div>
        {cash && <div className="text-right"><div className="text-xl font-semibold tabular">{gbp(job.quoteValue)}</div><div className="text-xs text-mute">quoted, ex VAT</div></div>}
      </div>

      {emergency && job.status !== "cancelled" && <CalloutPanel jobId={job.id} c={job.callout} expected={fromReq?.offers.find((o) => o.jobId === job.id)?.visitAt} phone={cust?.phone} office={mgr} />}
      <div className="flex flex-wrap gap-2">
        {job.status === "quoted" && mgr && job.startDate && <ActButton action={setJobStatus.bind(null, job.id, "booked")}>Customer accepted — book it</ActButton>}
        {job.status === "booked" && <ActButton action={setJobStatus.bind(null, job.id, "in_progress")}>Start job on site</ActButton>}
        {job.status === "in_progress" && (
          <div className="w-full sm:w-auto">
            <SignoffButton
              label={<>✍️ Job finished — customer signs off</>}
              className={btnPrimary}
              submit={finishJob.bind(null, job.id)}
              config={{
                title: "Customer sign-off", intro: "Hand the phone to the customer to sign the job off.",
                facts: [["Job", `${job.ref} · ${job.title}`], ["Address", job.address], ...(cust ? [["Customer", cust.name] as [string, string]] : [])],
                nameLabel: "Customer's name", defaultName: cust?.name, rolePlaceholder: "e.g. Homeowner",
                conditionLabel: "Are you happy with the work?", okLabel: "Yes — happy with it", badLabel: "There's a snag to sort", badPlaceholder: "e.g. a slate by the chimney looks loose",
                unsigned: { label: "Customer not there to sign?", reasonLabel: "Why isn't the customer signing?", reasonPlaceholder: "e.g. Not home — spoke on the phone, keys left with neighbour at no. 12", needsPhoto: false },
                submitLabel: "Sign off — job finished", done: "✓ Job finished and signed off — the office has been told.",
              }}
            />
          </div>
        )}
        <Link href={`/r/orders/new?job=${job.id}`} className={btnGhost}>Order materials</Link>
        {mgr && job.status !== "complete" && job.status !== "cancelled" && <ActButton action={setJobStatus.bind(null, job.id, "cancelled")} className={btnGhost} confirm="Cancel this job?">Cancel job</ActButton>}
      </div>

      {job.status !== "cancelled" && (() => {
        const state = planState(job);
        const open = job.status !== "complete";
        const p = job.plan;
        const readers = new Set(p?.read.map((r) => r.workerId));
        const { at: sAt, by: sBy, ...savedSc } = job.scaffoldPlan ?? ({} as NonNullable<typeof job.scaffoldPlan>);
        const initialSc = job.scaffoldPlan ? savedSc : defaultScaffold(job.takeoff ?? (fromReq?.house ? takeoffFromHouse(fromReq.house) : undefined), fromReq?.house?.storeys ?? 2);
        if (state === "none" && !mgr) return null;
        return (
          <Card title="📋 Action plan" action={state !== "none" ? <Link href={`/r/jobs/${job.id}/plan`} className="inline-flex min-h-10 items-center text-sm font-semibold text-brand">Open the plan →</Link> : undefined}>
            <p className="mb-3 text-sm">
              {state === "none" && "Work out the scaffold here and the roof materials below, then approve the plan: it goes straight to the crew and the customer."}
              {state === "draft" && <>Ready to check. {user.role === "owner" ? "Approving it sends it straight to" : "Once the owner approves it, it goes to"} the crew{job.crewIds.length ? ` (${job.crewIds.map((w) => workerName(db, w).split(" ")[0]).join(", ")})` : ""} and the customer.</>}
              {state === "approved" && p && <><Badge tone="green">Approved and sent</Badge> {dateOnly(p.approvedAt.slice(0, 10))}, by {userName(db, p.approvedBy)}. Read by {p.read.length} of {job.crewIds.length} crew{job.crewIds.length ? `: ${job.crewIds.map((w) => `${workerName(db, w).split(" ")[0]} ${readers.has(w) ? "✓" : "…"}`).join(", ")}` : ""}.</>}
              {state === "changed" && <><Badge tone="amber">Changed since it was sent</Badge> The measurements changed after the plan was approved. {user.role === "owner" ? "Approve it again to send the update." : "The owner needs to approve it again to send the update."}</>}
            </p>
            {open && user.role === "owner" && (state === "draft" || state === "changed") && (
              <div className="mb-3"><ActButton action={approveActionPlan.bind(null, job.id)} confirm={`Send the action plan to ${job.crewIds.length ? `${job.crewIds.length} crew` : "the crew when they're put on the job"} and the customer now?`}>✓ Approve and send to the crew and customer</ActButton></div>
            )}
            {mgr && open && <ScaffoldCalc key={sAt ?? "new"} jobId={job.id} initial={initialSc} saved={job.scaffoldPlan ? `${userName(db, sBy)}, ${dateOnly(sAt.slice(0, 10))}` : undefined} from={!job.scaffoldPlan && (job.takeoff || fromReq?.house) ? (job.takeoff ? "the roof measurements" : "the customer's 3D home") : undefined} />}
          </Card>
        );
      })()}

      {job.signoff && (
        <Card title="Customer sign-off">
          <SignoffView s={job.signoff} src={`/api/signoff/job/${job.id}`} verb="Signed off by" byName={userName(db, job.signoff.by)} record={`/r/records/job/${job.id}`} />
        </Card>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <JobWeather me={me} job={job} />
          <JobSafety me={me} job={job} />
          <JobPhotos me={me} job={job} />
          <Card title="Job history — deliveries">
            {(() => {
              // Every delivery step for this job: the orders' own records plus anything logged on the job itself.
              const fromOrders = ordersForJob(db, job).flatMap((o) => o.events.map((e) => ({ at: e.at, by: e.by, text: `${o.id}: ${e.text}`, ref: o.id })));
              const extra = (job.log ?? []).filter((l) => !l.ref);
              const items = [...fromOrders, ...extra].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40);
              return items.length ? (
                <ol className="space-y-2 text-sm">
                  {items.map((e, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" />
                      <div className="min-w-0">
                        <div>{e.ref ? <><Link href={`/r/orders/${e.ref}`} className="font-semibold text-brand">{e.ref}</Link>{e.text.slice(e.ref.length)}</> : e.text}</div>
                        <div className="text-xs text-mute">{userName(db, e.by)} · {when(e.at)}</div>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : <p className="text-sm text-mute">No deliveries for this job yet. Use “Order materials” to send one to the site.</p>;
            })()}
          </Card>
          {(() => { const req = fromReq; return req?.photos?.length && job.status !== "cancelled" ? <Card title={`📷 Homeowner's photos (${req.photos.length})`}><p className="mb-2 text-sm text-mute">Sent with their request{req.description ? ` — “${req.description}”` : ""}. Tap to open full size.</p><RequestPhotos req={req} /></Card> : null; })()}
          {(() => { const c = job.status !== "complete" && job.status !== "cancelled" ? choicesForJob(db, job.id) : null; return c ? <HomeownerChoicesCard jobId={job.id} c={c} canApprove={mgr} /> : null; })()}
          <Card title="Site materials" action={<Link href={`/r/jobs/${job.id}/restock`} className="inline-flex min-h-10 items-center text-sm font-semibold text-brand">Full list →</Link>}>
            <div id="materials" className="scroll-mt-40" />
            {site ? <div className="mb-3"><RestockPanel s={site} canApprove={mgr} showPrices={cash} /></div>
              : (job.status === "booked" || job.status === "in_progress") && siteList.length > 0 && <p className="mb-3 font-semibold text-good">✓ Everything this job needs is delivered or on the way.</p>}
            <SiteMaterialsTable lines={siteList} />
            {mgr && job.status !== "complete" && job.status !== "cancelled" && ROOF_JOBS.has(job.type) && (() => {
              const { at, by, ...saved } = job.takeoff ?? ({} as NonNullable<typeof job.takeoff>);
              const initial = job.takeoff ? saved : fromReq?.house ? takeoffFromHouse(fromReq.house) : defaultTakeoff(job.type === "retile" ? "TL-MOD-SG" : "SL-SP-5025");
              return <RoofTakeoff key={at ?? "new"} jobId={job.id} initial={initial} from={!job.takeoff && fromReq?.house ? "the customer's 3D home" : undefined} catalog={networkCatalog(db)} saved={job.takeoff ? `${userName(db, by)}, ${dateOnly(at.slice(0, 10))}` : undefined} />;
            })()}
            {mgr && job.status !== "complete" && job.status !== "cancelled" && <MaterialsEditor jobId={job.id} current={materialsPlan(job)} suggested={suggestedPlan(job)} catalog={networkCatalog(db)} custom={!!job.materials?.length} by={job.materialsBy?.name} />}
          </Card>
          <Card title={`Materials for this job (${orders.length} order${orders.length === 1 ? "" : "s"})`} action={<Link href={`/r/orders/new?job=${job.id}`} className={btnPrimary}>+ Order</Link>}>
            <OrderList rows={orders} base="/r/orders" showRoofer={false} hidePrices={!cash} empty="No materials ordered for this job yet." />
            {cash && orders.length > 0 && <p className="mt-2 text-sm text-mute">Materials so far: <b>{gbp(materialsCost(db, job))}</b></p>}
          </Card>
        </div>
        <div className="order-first min-w-0 space-y-5 lg:order-none">
          <Card title="Job">
            <dl className="space-y-2 text-sm">
              <div className="grid grid-cols-[6.5rem_1fr] gap-2"><dt className="text-mute">Type</dt><dd>{JOB_TYPE_LABEL[job.type]}</dd></div>
              <div className="grid grid-cols-[6.5rem_1fr] gap-2"><dt className="text-mute">Start</dt><dd>{job.startDate ? `${dateOnly(job.startDate)} · ${job.days} day${job.days === 1 ? "" : "s"}` : "Not booked"}</dd></div>
              <div className="grid grid-cols-[6.5rem_1fr] gap-2"><dt className="text-mute">Crew</dt><dd>{job.crewIds.length ? job.crewIds.map((w) => workerName(db, w)).join(", ") : "Not assigned"}{mgr && job.status !== "complete" && job.status !== "cancelled" && <> · <Link href="/r/assign" className="font-semibold text-brand">Change</Link></>}</dd></div>
              <div className="grid grid-cols-[6.5rem_1fr] gap-2"><dt className="text-mute">Customer</dt><dd>{cust?.name}<br /><span className="text-mute">{cust?.phone}</span></dd></div>
              {job.notes && <div className="grid grid-cols-[6.5rem_1fr] gap-2"><dt className="text-mute">Notes</dt><dd>{job.notes}</dd></div>}
            </dl>
          </Card>
          {cash && <JobProfit me={me} job={job} />}
          {cash && <JobMoney me={me} job={job} />}
        </div>
      </div>
    </div>
  );
}
