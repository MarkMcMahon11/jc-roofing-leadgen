import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { FINE_STATUS, FINE_TYPE } from "@/lib/biz/fleet";
import { setFineStatus } from "@/lib/biz/fleet-actions";
import { clock, dateOnly, gbp, ymd } from "@/lib/format";
import { ActButton } from "@/components/ActButton";
import { Badge, Card, Empty, btnDanger, btnGhost, btnPrimary } from "@/components/ui";
import { FineForm, NameDriverForm } from "@/components/biz/fleet/FleetForms";
import type { Fine } from "@/lib/types";

export const metadata = { title: "Fines" };
const DAY = 86_400_000;
const daysTo = (day: string, today: string) => Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / DAY);

export default async function FinesPage() {
  const { db, org, user } = await requireMe("roofer", ["owner", "office"]);
  const owner = user.role === "owner";
  const now = clock();
  const today = ymd(now);
  const vans = db.vehicles.filter((v) => v.rooferId === org.id).sort((a, b) => a.reg.localeCompare(b.reg));
  const workers = db.workers.filter((w) => w.rooferId === org.id);
  const drivers = workers.filter((w) => w.active && w.drives).sort((a, b) => a.name.localeCompare(b.name)).map((w) => ({ id: w.id, name: w.name }));
  const all = db.fines.filter((f) => f.rooferId === org.id).sort((a, b) => a.nameBy.localeCompare(b.nameBy));
  const open = all.filter((f) => f.status === "to_name" || f.status === "named" || f.status === "appealed");
  const closed = all.filter((f) => f.status === "paid" || f.status === "recharged").sort((a, b) => b.date.localeCompare(a.date));

  const FineRow = ({ f }: { f: Fine }) => {
    const v = vans.find((x) => x.id === f.vehicleId);
    const w = workers.find((x) => x.id === f.workerId);
    const left = daysTo(f.nameBy, today);
    const reduced = f.discountBy && f.discountBy >= today ? daysTo(f.discountBy, today) : null;
    return (
      <li className="py-4 first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold">{FINE_TYPE[f.type]} · {f.description}</div>
            <div className="text-sm text-mute">{v ? <Link href={`/r/vans/${v.id}`} className="font-mono text-brand">{v.reg}</Link> : "Van removed"} · {dateOnly(f.date)}{f.location ? ` · ${f.location}` : ""} · ref {f.ref}</div>
            <div className="mt-1 text-sm">
              {owner && <b className="tabular">{gbp(f.amount)}</b>}{f.points ? <span className="ml-2">{f.points} point{f.points === 1 ? "" : "s"}</span> : null}
              {w && <span className="ml-2 text-mute">Driver: {w.name}{f.status === "to_name" ? " (not confirmed)" : ""}</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge tone={FINE_STATUS[f.status].tone}>{FINE_STATUS[f.status].label}</Badge>
            {f.status === "to_name" && <Badge tone={left < 0 ? "red" : left <= 7 ? "red" : "amber"}>{left < 0 ? `Deadline passed ${-left}d ago` : left === 0 ? "Name today" : `${left} days to name`}</Badge>}
            {reduced !== null && (f.status === "to_name" || f.status === "named") && <Badge tone="blue">Reduced rate {reduced === 0 ? "ends today" : `${reduced} more day${reduced === 1 ? "" : "s"}`}</Badge>}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          {f.status === "to_name" && <div className="w-full sm:w-auto sm:min-w-72"><NameDriverForm fine={f} drivers={drivers} /></div>}
          {owner && (f.status === "to_name" || f.status === "named" || f.status === "appealed") && <ActButton action={setFineStatus.bind(null, f.id, "paid")} className={btnPrimary} confirm={`Record the company paying ${gbp(f.amount)}? It goes into running costs.`}>Company paid it</ActButton>}
          {(f.status === "to_name" || f.status === "named") && <ActButton action={setFineStatus.bind(null, f.id, "appealed")} className={btnGhost}>Appealing</ActButton>}
          {f.status !== "paid" && f.status !== "recharged" && <ActButton action={setFineStatus.bind(null, f.id, "cancelled")} className={btnDanger} confirm="Appeal won or sent in error? This removes the fine and takes back any points it added.">Cancelled / appeal won</ActButton>}
          {owner && f.status === "paid" && <ActButton action={setFineStatus.bind(null, f.id, "recharged")} className={btnGhost} confirm="The driver has paid the company back? The cost comes off running costs.">Driver paid it back</ActButton>}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Fines</h1>
        <p className="text-mute">Parking, speeding and bus-lane notices. You usually have 28 days to name the driver, and 14 days to pay the reduced amount.</p>
      </div>
      <Card title={`Open (${open.length})`}>
        {open.length ? <ul className="divide-y divide-edge">{open.map((f) => <FineRow key={f.id} f={f} />)}</ul> : <Empty>No open fines. 👍</Empty>}
        <div className="mt-4"><FineForm vans={vans.map((v) => ({ id: v.id, reg: v.reg, driverId: v.driverId }))} drivers={drivers} today={today} /></div>
      </Card>
      {closed.length > 0 && <Card title={`Paid (${closed.length})`}><ul className="divide-y divide-edge">{closed.map((f) => <FineRow key={f.id} f={f} />)}</ul></Card>}
    </div>
  );
}
