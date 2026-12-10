import type { Me } from "@/lib/auth";
import type { Job } from "@/lib/types";
import { canManage, workerName } from "@/lib/biz/common";
import { ASBESTOS_LABEL, asbestosProblem, permitMissing, ramsOf, ramsUnsigned, scaffoldState, wtnMissing } from "@/lib/biz/safety";
import { recordScaffoldInspection } from "@/lib/biz/safety-actions";
import { clock, dateOnly, when } from "@/lib/format";
import { Badge, Card, btnGhost } from "@/components/ui";
import { ActButton } from "@/components/ActButton";
import { AsbestosSelect, RamsEditor, ScaffoldForm, SignRams, SkipForm } from "./SafetyForms";

const Row = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <div className="grid grid-cols-[7.5rem_1fr] gap-2 text-sm"><dt className="text-mute">{k}</dt><dd className="min-w-0 break-words">{children}</dd></div>
);
const Alert = ({ children }: { children: React.ReactNode }) => <p role="alert" className="rounded-lg border border-red-200 bg-bad-tint px-3 py-2 text-sm font-medium text-bad">{children}</p>;
const Sub = ({ children }: { children: React.ReactNode }) => <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-mute">{children}</h3>;

/** Site safety & legal paperwork on the job page (read-only summary once the job is complete). */
export function JobSafety({ me, job }: { me: Me; job: Job }) {
  if (job.status === "quoted" || job.status === "cancelled") return null;
  const { db, user } = me;
  const now = clock();
  const done = job.status === "complete";
  const office = canManage(user.role);
  const mgr = office && !done;
  const crewCan = (office || user.role === "crew") && !done;
  const rams = ramsOf(job);
  const unsigned = ramsUnsigned(job);
  const sc = scaffoldState(job, now);
  const asb = done ? null : asbestosProblem(db, job);
  const wtn = wtnMissing(job);
  const permit = permitMissing(job);
  const problems = (done ? 0 : unsigned.length) + (sc?.due ? 1 : 0) + (asb ? 1 : 0) + (permit ? 1 : 0) + (wtn ? 1 : 0);

  return (
    <Card title={done ? "Safety paperwork" : "Site safety"} action={problems ? <Badge tone="red">Needs attention</Badge> : <Badge tone="green">In order</Badge>}>
      <div className="space-y-5">
        {/* ---- RAMS ---- */}
        <section>
          <Sub>Risk assessment & method statement (RAMS)</Sub>
          {!done && unsigned.length > 0 && <Alert>RAMS not signed by {unsigned.map((w) => workerName(db, w)).join(", ")}. Don&apos;t start the job until the whole crew has read and signed it.</Alert>}
          {!done && job.crewIds.length === 0 && <p className="text-sm text-warn">No crew on this job yet — add the crew so they can sign the RAMS.</p>}
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <div className="text-sm font-medium">Hazards</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">{rams.hazards.map((h, i) => <li key={i}>{h}</li>)}</ul>
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium">Method</div>
              <p className="mt-1 text-sm">{rams.method}</p>
            </div>
          </div>
          {job.crewIds.length > 0 && (
            <ul className="mt-3 divide-y divide-edge rounded-lg border border-edge">
              {job.crewIds.map((w) => {
                const s = rams.signed.find((x) => x.workerId === w);
                return (
                  <li key={w} className="flex min-h-10 flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                    <span className="min-w-0">{workerName(db, w)}</span>
                    {s ? <Badge tone="green">Signed {when(s.at)}</Badge> : <Badge tone="red">Not signed</Badge>}
                  </li>
                );
              })}
            </ul>
          )}
          {crewCan && <SignRams jobId={job.id} unsigned={unsigned.map((id) => ({ id, name: workerName(db, id) }))} />}
          {mgr && <RamsEditor jobId={job.id} hazards={rams.hazards} method={rams.method} />}
        </section>

        {/* ---- Asbestos ---- */}
        <section>
          <Sub>Asbestos</Sub>
          {asb && <Alert>{asb}</Alert>}
          {mgr ? <AsbestosSelect jobId={job.id} value={job.asbestos ?? "not_needed"} /> : <dl className="space-y-1"><Row k="Status">{ASBESTOS_LABEL[job.asbestos ?? "not_needed"]}</Row></dl>}
        </section>

        {/* ---- Scaffold ---- */}
        <section>
          <Sub>Scaffold</Sub>
          {job.scaffold && sc ? (
            <>
              {sc.overdue && <Alert>Scaffold inspection overdue — last one {sc.daysSince} days ago. It must be inspected every 7 days; nobody goes up until it&apos;s tagged.</Alert>}
              {sc.due && !sc.overdue && <Alert>Scaffold inspection due today.</Alert>}
              <dl className="mt-2 space-y-1">
                <Row k="Company">{job.scaffold.company}</Row>
                <Row k="Put up">{dateOnly(job.scaffold.erectedAt)}</Row>
                <Row k="Last inspection">
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    {job.scaffold.lastInspection ? dateOnly(job.scaffold.lastInspection) : "At hand-over"}
                    {sc.due ? <Badge tone="red">Inspection due</Badge> : sc.active ? <Badge tone={sc.dueTomorrow ? "amber" : "green"}>Next due {dateOnly(sc.nextDue)}</Badge> : null}
                  </span>
                </Row>
                <Row k="Taken down">{job.scaffold.struckAt ? dateOnly(job.scaffold.struckAt) : "Still up"}</Row>
              </dl>
              {crewCan && sc.active && <div className="mt-2"><ActButton action={recordScaffoldInspection.bind(null, job.id)} className={sc.due ? undefined : btnGhost}>Record inspection today</ActButton></div>}
            </>
          ) : <p className="text-sm text-mute">No scaffold on this job.</p>}
          {office && <ScaffoldForm jobId={job.id} scaffold={job.scaffold} />}
        </section>

        {/* ---- Skip & waste ---- */}
        <section>
          <Sub>Skip & waste</Sub>
          {job.skip ? (
            <>
              {wtn && <Alert>Waste transfer note missing — SEPA duty of care needs one for every skip. Get the ref from {job.skip.company}.</Alert>}
              {permit && <div className="mt-2"><Alert>Skip sits on the road — council permit needed before it&apos;s delivered.</Alert></div>}
              <dl className="mt-2 space-y-1">
                <Row k="Company">{job.skip.company}{job.skip.size ? ` · ${job.skip.size}` : ""}</Row>
                <Row k="Delivered">{job.skip.deliveredAt ? dateOnly(job.skip.deliveredAt) : "Not yet"}</Row>
                <Row k="Collected">{job.skip.collectedAt ? dateOnly(job.skip.collectedAt) : "Not yet"}</Row>
                <Row k="Transfer note">{job.skip.wtnRef ?? <span className={wtn ? "text-bad" : "text-mute"}>None yet</span>}</Row>
                <Row k="Road permit">{job.skip.permitNeeded ? job.skip.permitRef ?? <span className={permit ? "text-bad" : "text-mute"}>Needed, none recorded</span> : "Not needed"}</Row>
              </dl>
            </>
          ) : <p className="text-sm text-mute">No skip on this job.</p>}
          {office && <SkipForm jobId={job.id} skip={job.skip} />}
        </section>
      </div>
    </Card>
  );
}
