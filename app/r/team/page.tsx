import { requireMe } from "@/lib/auth";
import { expiry, expiryText } from "@/lib/biz/safety";
import { removeCard, setCrewDayTexts, setWorkerActive } from "@/lib/biz/team-actions";
import { crewDayLines } from "@/lib/biz/crewday";
import { clock, dateOnly, gbp } from "@/lib/format";
import { Badge, Card, Empty, btnDanger, btnGhost } from "@/components/ui";
import { ActButton } from "@/components/ActButton";
import { CardForm, WorkerForm } from "@/components/biz/team/TeamForms";
import type { Worker } from "@/lib/types";

export const metadata = { title: "Team" };

const CIS: Record<NonNullable<Worker["cis"]>["status"], string> = { gross: "CIS gross", net20: "CIS 20%", net30: "CIS 30%" };

function WorkerCard({ w, now }: { w: Worker; now: number }) {
  const ins = w.insuranceExpires ? expiry(w.insuranceExpires, now) : null;
  return (
    <li className="min-w-0 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold">{w.name} {!w.active && <Badge>Left</Badge>}</div>
          <div className="text-sm text-mute">{w.trade} · {w.kind === "subcontractor" ? "Subcontractor" : "Employee"} · {gbp(w.dayRate)}/day</div>
          {w.phone && <a href={`tel:${w.phone.replace(/\s/g, "")}`} className="inline-flex min-h-10 items-center text-sm text-brand">{w.phone}</a>}
        </div>
        {w.kind === "subcontractor" && (
          <div className="flex flex-wrap gap-1.5">
            {w.cis ? <Badge tone={w.cis.status === "net30" ? "amber" : "blue"}>{CIS[w.cis.status]}</Badge> : <Badge tone="red">No CIS status</Badge>}
            {!w.cis?.utr && <Badge tone="amber">No UTR</Badge>}
          </div>
        )}
      </div>
      {w.kind === "subcontractor" && (
        <div className="mt-1 text-sm">
          {w.cis?.utr && <span className="text-mute">UTR {w.cis.utr} · </span>}
          Insurance: {w.insuranceExpires ? <>{dateOnly(w.insuranceExpires)} {ins && ins.state !== "ok" && <Badge tone={ins.state === "expired" ? "red" : "amber"}>{expiryText(ins)}</Badge>}</> : <Badge tone="red">No certificate on file</Badge>}
        </div>
      )}
      <ul className="mt-2 flex flex-col gap-1.5">
        {w.cards.map((c, i) => {
          const e = expiry(c.expires, now);
          return (
            <li key={`${c.type}${i}`} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">{c.type}</span><span className="text-mute">{c.number}</span>
              <Badge tone={e.state === "expired" ? "red" : e.state === "soon" ? "amber" : "green"}>{e.state === "ok" ? `to ${dateOnly(c.expires)}` : expiryText(e)}</Badge>
              {w.active && <ActButton action={removeCard.bind(null, w.id, i)} className={`${btnGhost} min-h-10 px-2 text-xs`} confirm={`Remove ${w.name}'s ${c.type} card?`}>Remove</ActButton>}
            </li>
          );
        })}
        {!w.cards.length && <li className="text-sm text-bad">No cards on file</li>}
      </ul>
      {w.active && <CardForm workerId={w.id} />}
      <div className="flex flex-wrap items-center gap-2">
        <WorkerForm worker={w} />
        {w.active
          ? <ActButton action={setWorkerActive.bind(null, w.id, false)} className={btnDanger} confirm={`Mark ${w.name} as no longer working for you? Their history is kept.`}>No longer with us</ActButton>
          : <ActButton action={setWorkerActive.bind(null, w.id, true)} className={btnGhost}>Bring back</ActButton>}
      </div>
    </li>
  );
}

export default async function TeamPage() {
  const { db, org } = await requireMe("roofer", ["owner"]);
  const now = clock();
  const mine = db.workers.filter((w) => w.rooferId === org.id).sort((a, b) => a.name.localeCompare(b.name));
  const active = mine.filter((w) => w.active);
  const left = mine.filter((w) => !w.active);
  const emp = active.filter((w) => w.kind === "employee");
  const subs = active.filter((w) => w.kind === "subcontractor");
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Team & subcontractors</h1>
        <p className="text-mute">Cards, CIS and insurance in one place. Renewals are flagged 30 days ahead.</p>
      </div>
      <Card title="Morning texts">
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="min-w-0 flex-1">{org.crewDayTexts ? "On." : "Off."} Each morning, everyone with a phone number gets their job for today and tomorrow — address, day of the job, deliveries due — and you get a short briefing.</p>
          <ActButton action={setCrewDayTexts.bind(null, !org.crewDayTexts)} className={org.crewDayTexts ? btnGhost : undefined}>{org.crewDayTexts ? "Turn off" : "Turn on"}</ActButton>
        </div>
        {(() => {
          const w = emp.find((x) => x.phone && (crewDayLines(db, org, x.id, now).today.length || crewDayLines(db, org, x.id, now).tomorrow.length));
          if (!w) return null;
          const l = crewDayLines(db, org, w.id, now);
          return <p className="mt-2 whitespace-pre-line rounded-lg bg-slate-100 p-3 text-xs text-mute">Example for {w.name}: {[l.today.length ? `Today: ${l.today.join(" | ")}` : "Nothing booked for you today.", l.tomorrow.length ? `Tomorrow: ${l.tomorrow.join(" | ")}` : ""].filter(Boolean).join("\n")}</p>;
        })()}
      </Card>
      <Card title="Add someone"><WorkerForm /></Card>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title={`Employees (${emp.length})`}>{emp.length ? <ul className="divide-y divide-edge">{emp.map((w) => <WorkerCard key={w.id} w={w} now={now} />)}</ul> : <Empty>No employees yet.</Empty>}</Card>
        <Card title={`Subcontractors (${subs.length})`}>{subs.length ? <ul className="divide-y divide-edge">{subs.map((w) => <WorkerCard key={w.id} w={w} now={now} />)}</ul> : <Empty>No subcontractors yet.</Empty>}</Card>
      </div>
      {left.length > 0 && <Card title={`No longer with us (${left.length})`}><ul className="divide-y divide-edge">{left.map((w) => <WorkerCard key={w.id} w={w} now={now} />)}</ul></Card>}
    </div>
  );
}
