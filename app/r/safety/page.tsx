import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { canManage, jobsOf, workerName } from "@/lib/biz/common";
import { asbestosProblem, cardAlerts, expiryText, insuranceAlerts, isOpen, permitMissing, ramsUnsigned, scaffoldState, wtnMissing } from "@/lib/biz/safety";
import { recordScaffoldInspection } from "@/lib/biz/safety-actions";
import { clock, dateOnly } from "@/lib/format";
import { Badge, Card, Empty, Stat, btnGhost } from "@/components/ui";
import { ActButton } from "@/components/ActButton";
import { SignRams } from "@/components/biz/safety/SafetyForms";
import type { Job } from "@/lib/types";

export const metadata = { title: "Site safety" };

const JobLink = ({ job }: { job: Job }) => (
  <Link href={`/r/jobs/${job.id}`} className="font-medium text-brand">{job.ref}</Link>
);
const Item = ({ children }: { children: React.ReactNode }) => <li className="min-w-0 py-3 text-sm first:pt-0 last:pb-0">{children}</li>;

export default async function SafetyPage() {
  const { db, org, user } = await requireMe("roofer");
  const now = clock();
  const mgr = canManage(user.role);
  const all = jobsOf(db, org.id);
  const open = all.filter(isOpen).sort((a, b) => (a.startDate ?? "").localeCompare(b.startDate ?? ""));

  const rams = open.filter((j) => ramsUnsigned(j).length > 0);
  const scaffold = all.map((j) => ({ j, s: scaffoldState(j, now) })).filter((x) => x.s && (x.s.due || x.s.dueTomorrow)).sort((a, b) => a.s!.nextDue.localeCompare(b.s!.nextDue));
  const wtn = all.filter(wtnMissing).sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const permits = open.filter(permitMissing);
  const asbestos = open.map((j) => ({ j, a: asbestosProblem(db, j) })).filter((x) => x.a);
  const cards = cardAlerts(db, org.id, now);
  const ins = insuranceAlerts(db, org.id, now);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Site safety</h1>
        <p className="text-mute">RAMS, scaffold inspections, waste paperwork and tickets for every open job.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="RAMS unsigned" value={rams.length} tone={rams.length ? "bad" : "good"} />
        <Stat label="Scaffold checks" value={scaffold.filter((x) => x.s!.due).length} sub={`${scaffold.filter((x) => !x.s!.due).length} due tomorrow`} tone={scaffold.some((x) => x.s!.due) ? "bad" : "good"} />
        <Stat label="Asbestos checks" value={asbestos.length} tone={asbestos.length ? "bad" : "good"} />
        <Stat label="Missing WTN" value={wtn.length} tone={wtn.length ? "warn" : "good"} />
        <Stat label="Road permits" value={permits.length} tone={permits.length ? "warn" : "good"} />
        <Stat label="Cards & insurance" value={cards.length + ins.length} tone={cards.some((c) => c.e.state === "expired") || ins.some((c) => c.e.state === "expired") ? "bad" : cards.length + ins.length ? "warn" : "good"} href={mgr ? "/r/team" : undefined} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title={`RAMS not signed (${rams.length})`}>
          {rams.length ? (
            <ul className="divide-y divide-edge">
              {rams.map((j) => {
                const un = ramsUnsigned(j);
                return (
                  <Item key={j.id}>
                    <div className="flex flex-wrap items-center gap-2"><JobLink job={j} /> <span className="min-w-0 text-mute">{j.address}</span>{j.status === "in_progress" && <Badge tone="red">On site</Badge>}</div>
                    <div className="mt-1">Waiting on: {un.map((w) => workerName(db, w)).join(", ")}{j.startDate && <span className="text-mute"> · starts {dateOnly(j.startDate)}</span>}</div>
                    <SignRams jobId={j.id} unsigned={un.map((id) => ({ id, name: workerName(db, id) }))} />
                  </Item>
                );
              })}
            </ul>
          ) : <Empty>Every crew member has signed the RAMS for their jobs.</Empty>}
        </Card>

        <Card title={`Scaffold inspections (${scaffold.length})`}>
          {scaffold.length ? (
            <ul className="divide-y divide-edge">
              {scaffold.map(({ j, s }) => (
                <Item key={j.id}>
                  <div className="flex flex-wrap items-center gap-2"><JobLink job={j} /> <span className="min-w-0 text-mute">{j.scaffold?.company}</span>
                    {s!.overdue ? <Badge tone="red">Overdue · {s!.daysSince} days</Badge> : s!.due ? <Badge tone="red">Due today</Badge> : <Badge tone="amber">Due tomorrow</Badge>}
                  </div>
                  <div className="mt-1 text-mute">Last inspected {dateOnly(s!.last)} · {j.address}</div>
                  <div className="mt-2"><ActButton action={recordScaffoldInspection.bind(null, j.id)} className={btnGhost}>Record inspection today</ActButton></div>
                </Item>
              ))}
            </ul>
          ) : <Empty>All scaffolds inspected within the last 7 days.</Empty>}
        </Card>

        <Card title={`Asbestos checks needed (${asbestos.length})`}>
          {asbestos.length ? (
            <ul className="divide-y divide-edge">
              {asbestos.map(({ j, a }) => (
                <Item key={j.id}><div className="flex flex-wrap items-center gap-2"><JobLink job={j} /> <span className="min-w-0 text-mute">{j.address}</span></div><div className="mt-1 text-bad">{a}</div></Item>
              ))}
            </ul>
          ) : <Empty>No pre-2000 buildings waiting on an asbestos check.</Empty>}
        </Card>

        <Card title={`Skips: transfer notes & permits (${wtn.length + permits.length})`}>
          {wtn.length + permits.length ? (
            <ul className="divide-y divide-edge">
              {permits.map((j) => (
                <Item key={`p${j.id}`}><div className="flex flex-wrap items-center gap-2"><JobLink job={j} /> <Badge tone="amber">Road permit needed</Badge></div><div className="mt-1 text-mute">{j.skip?.company} · {j.address}</div></Item>
              ))}
              {wtn.map((j) => (
                <Item key={`w${j.id}`}><div className="flex flex-wrap items-center gap-2"><JobLink job={j} /> <Badge tone="amber">No waste transfer note</Badge></div><div className="mt-1 text-mute">{j.skip?.company}{j.skip?.collectedAt ? ` · collected ${dateOnly(j.skip.collectedAt)}` : ""}</div></Item>
              ))}
            </ul>
          ) : <Empty>Every skip has its waste transfer note and permit.</Empty>}
          {wtn.length > 0 && <p className="mt-3 text-xs text-mute">SEPA duty of care: keep a waste transfer note for every skip for 2 years.</p>}
        </Card>

        <Card title={`Crew cards (${cards.length})`} action={mgr ? <Link href="/r/team" className={btnGhost}>Team</Link> : undefined}>
          {cards.length ? (
            <ul className="divide-y divide-edge">
              {cards.map(({ worker, card, e }) => (
                <Item key={`${worker.id}${card.type}`}><div className="flex flex-wrap items-center justify-between gap-2"><span>{worker.name} · {card.type}</span><Badge tone={e.state === "expired" ? "red" : "amber"}>{expiryText(e)}</Badge></div></Item>
              ))}
            </ul>
          ) : <Empty>No cards expired or expiring in the next 30 days.</Empty>}
        </Card>

        <Card title={`Subcontractor insurance (${ins.length})`}>
          {ins.length ? (
            <ul className="divide-y divide-edge">
              {ins.map(({ worker, e }) => (
                <Item key={worker.id}><div className="flex flex-wrap items-center justify-between gap-2"><span>{worker.name} · public liability</span><Badge tone={e.state === "expired" ? "red" : "amber"}>{expiryText(e)}</Badge></div></Item>
              ))}
            </ul>
          ) : <Empty>All subcontractors&apos; insurance is in date for the next 30 days.</Empty>}
        </Card>
      </div>
    </div>
  );
}
