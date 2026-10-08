import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { clashesFor } from "@/lib/biz/assign";
import { customerOf, JOB_STATUS_LABEL } from "@/lib/biz/common";
import { clock, dateOnly, ymd } from "@/lib/format";
import { Badge, Card, Empty } from "@/components/ui";
import { CrewPicker } from "@/components/biz/CrewPicker";
import { InviteButton } from "@/components/biz/InviteButton";

export default async function Assign() {
  const { db, org } = await requireMe("roofer", ["owner", "office"]);
  const workers = db.workers.filter((w) => w.rooferId === org.id && w.active);
  const jobs = db.jobs.filter((j) => j.rooferId === org.id && (j.status === "booked" || j.status === "in_progress" || (j.status === "quoted" && j.startDate)))
    .sort((a, b) => (a.startDate ?? "9").localeCompare(b.startDate ?? "9"));
  const hasAccount = (wid: string) => db.users.some((u) => u.orgId === org.id && u.workerId === wid);
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Crew assignment</h1>
      <p className="mb-4 max-w-3xl text-sm text-mute">Pick who goes on each job. When you save, everyone added gets the job, address, start date and who they&apos;re with on WhatsApp — and in their own app account if they have one. Anyone taken off is told too. Clashes with other jobs on the same days are flagged.</p>
      <div className="space-y-4">
        {jobs.length ? jobs.map((j) => {
          const clash = clashesFor(db, j, ymd(clock())); // only clashes from today on matter
          return (
            <Card key={j.id} title={<span className="flex flex-wrap items-center gap-2"><Link href={`/r/jobs/${j.id}`} className="hover:underline">{j.ref} · {j.title}</Link><Badge tone={j.status === "in_progress" ? "amber" : "blue"}>{JOB_STATUS_LABEL[j.status]}</Badge></span>}>
              <p className="mb-2 text-sm text-mute">{customerOf(db, j)?.name} · {j.address} · {j.startDate ? `${j.status === "in_progress" ? "started" : "starts"} ${dateOnly(j.startDate)} · ${j.days} day${j.days === 1 ? "" : "s"}` : "no date"}</p>
              <CrewPicker jobId={j.id} current={j.crewIds} workers={workers.map((w) => ({ id: w.id, name: w.name, trade: w.trade, kind: w.kind, hasAccount: hasAccount(w.id), clash: clash.get(w.id)?.map((c) => `${c.refs.join(", ")} (${dateOnly(c.day)})`).slice(0, 2).join("; ") }))} />
            </Card>
          );
        }) : <Card><Empty>No booked jobs to staff. Book a job first.</Empty></Card>}
        <Card title="Employee app accounts">
          <p className="mb-3 text-sm text-mute">Each employee can have their own login inside {org.name.replace(" (demo)", "")}: they see their jobs, get assignment notices, clock in and sign RAMS. Press Invite and send them the link.</p>
          <ul className="-mx-4 divide-y divide-edge">
            {workers.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0 flex-1"><b>{w.name}</b> <span className="text-mute">· {w.trade} · {w.phone}</span></span>
                {hasAccount(w.id) ? <Badge tone="green">Has an account</Badge> : <InviteButton workerId={w.id} name={w.name} />}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
