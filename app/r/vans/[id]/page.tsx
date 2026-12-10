import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { deadlineText, DOC_LABEL, FINE_STATUS, licenceState, plusMonths, SERVICE_TYPE, vanCosts, vanDeadlines, VEHICLE_STATUS } from "@/lib/biz/fleet";
import { removeVan, setServiceStatus, setVanStatus } from "@/lib/biz/fleet-actions";
import { clock, dateOnly, gbp, ymd } from "@/lib/format";
import { ActButton } from "@/components/ActButton";
import { Badge, Card, Empty, btnDanger, btnGhost } from "@/components/ui";
import { MileageForm, ServiceDone, ServiceForm, VanForm } from "@/components/biz/fleet/FleetForms";
import type { Vehicle } from "@/lib/types";

export const metadata = { title: "Van" };

export default async function VanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, org, user } = await requireMe("roofer", ["owner", "office"]);
  const van = db.vehicles.find((v) => v.id === id && v.rooferId === org.id);
  if (!van) notFound();
  const now = clock();
  const today = ymd(now);
  const owner = user.role === "owner";
  const workers = db.workers.filter((w) => w.rooferId === org.id);
  const drivers = workers.filter((w) => w.active && w.drives).sort((a, b) => a.name.localeCompare(b.name)).map((w) => ({ id: w.id, name: w.name }));
  const driver = workers.find((w) => w.id === van.driverId);
  const lic = driver ? licenceState(driver, now) : null;
  const st = VEHICLE_STATUS[van.status];
  const deadlines = vanDeadlines(van, now);
  const visits = db.vanServices.filter((s) => s.vehicleId === van.id).sort((a, b) => b.date.localeCompare(a.date));
  const open = visits.filter((s) => s.status !== "done").reverse();
  const done = visits.filter((s) => s.status === "done");
  const fines = db.fines.filter((f) => f.vehicleId === van.id).sort((a, b) => b.date.localeCompare(a.date));
  const yearCost = vanCosts(db, van.id, plusMonths(today, -12));
  const others = (Object.keys(VEHICLE_STATUS) as Vehicle["status"][]).filter((s) => s !== van.status);

  return (
    <div className="space-y-5">
      <Link href="/r/vans" className="inline-flex min-h-10 items-center text-sm text-brand">← All vans</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold">
            <span className="rounded border border-amber-400 bg-amber-300 px-2 py-0.5 font-mono tracking-wider text-black">{van.reg}</span>
            <span>{van.make} {van.model}</span>
          </h1>
          <p className="text-mute">{van.kind} · {van.fuel}{van.year ? ` · ${van.year}` : ""} · {van.mileage.toLocaleString("en-GB")} miles{van.mileageAt ? ` (read ${dateOnly(van.mileageAt)})` : ""}</p>
        </div>
        <Badge tone={st.tone}>{st.label}</Badge>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="Dates to watch">
          <ul className="divide-y divide-edge text-sm">
            {deadlines.map((d, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-medium">{d.what}</span>
                <span className="flex flex-wrap items-center gap-2">
                  {d.date && <span className="text-mute">{dateOnly(d.date)}</span>}
                  {d.miles !== undefined && <span className="text-mute">at {(van.nextServiceMiles ?? 0).toLocaleString("en-GB")} miles</span>}
                  <Badge tone={d.e.state === "expired" ? "red" : d.e.state === "soon" ? "amber" : "green"}>{d.e.state === "ok" ? "OK" : deadlineText(d)}</Badge>
                </span>
              </li>
            ))}
          </ul>
          {van.status === "off_road" && <p className="mt-2 text-xs text-mute">Off the road (SORN): tax and insurance aren&apos;t needed until it goes back on the road.</p>}
          <p className="mt-2 text-xs text-mute">Check the MOT and tax for free at gov.uk/check-mot-status and gov.uk/check-vehicle-tax.</p>
        </Card>

        <Card title="Driver and status">
          <div className="space-y-3 text-sm">
            <div>
              Usual driver: {driver ? <b>{driver.name}</b> : <span className="text-mute">nobody in particular</span>}
              {lic && (lic.expired || lic.points >= 9 || lic.checkDue) && (
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {lic.expired && <Badge tone="red">Licence expired</Badge>}
                  {lic.points >= 9 && <Badge tone="red">{lic.points} points</Badge>}
                  {lic.checkDue && <Badge tone="amber">DVLA check due</Badge>}
                </div>
              )}
            </div>
            <MileageForm van={van} />
            <div className="flex flex-wrap gap-2">
              {others.map((s) => <ActButton key={s} action={setVanStatus.bind(null, van.id, s)} className={btnGhost}>{VEHICLE_STATUS[s].label}</ActButton>)}
            </div>
            {van.notes && <p className="whitespace-pre-line text-mute">{van.notes}</p>}
          </div>
        </Card>
      </div>

      <Card title="Garage visits">
        {open.length > 0 && (
          <ul className="mb-4 space-y-3">
            {open.map((s) => (
              <li key={s.id} className="rounded-lg border border-edge p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{SERVICE_TYPE[s.type]}: {s.description}</span>
                  {s.status === "in" ? <Badge tone="red">In the garage</Badge> : <Badge tone="blue">Booked {dateOnly(s.date)}</Badge>}
                </div>
                <div className="text-mute">{s.garage}{owner ? ` · quoted ${gbp(s.cost)}` : ""}</div>
                <div className="mt-2 flex flex-wrap items-end gap-2">
                  {s.status === "booked" && <ActButton action={setServiceStatus.bind(null, s.id, "in")} className={btnGhost}>Dropped off at the garage</ActButton>}
                  <ServiceDone id={s.id} cost={s.cost} />
                  <ActButton action={setServiceStatus.bind(null, s.id, "cancel")} className={btnDanger} confirm="Cancel this booking?">Cancel booking</ActButton>
                </div>
              </li>
            ))}
          </ul>
        )}
        <ServiceForm vehicleId={van.id} mileage={van.mileage} today={today} />
        {done.length > 0 ? (
          <ul className="mt-4 divide-y divide-edge text-sm">
            {done.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><b>{SERVICE_TYPE[s.type]}</b> · {s.description} · {s.garage}{s.mileage ? ` · ${s.mileage.toLocaleString("en-GB")} miles` : ""}</span>
                <span className="text-mute">{dateOnly(s.doneAt ?? s.date)}{owner ? ` · ${gbp(s.cost)}` : ""}</span>
              </li>
            ))}
          </ul>
        ) : !open.length && <Empty>No garage visits recorded yet.</Empty>}
        {owner && <p className="mt-3 text-sm">Spent on this van in the last 12 months: <b className="tabular">{gbp(yearCost)}</b> <Link href="/r/costs" className="text-brand">running costs →</Link></p>}
      </Card>

      <Card title={`Fines (${fines.length})`} action={<Link href="/r/fines" className="text-sm text-brand">All fines →</Link>}>
        {fines.length ? (
          <ul className="divide-y divide-edge text-sm">
            {fines.map((f) => {
              const w = workers.find((x) => x.id === f.workerId);
              return <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>{dateOnly(f.date)} · {f.description}{w ? ` · ${w.name}` : ""}</span><Badge tone={FINE_STATUS[f.status].tone}>{FINE_STATUS[f.status].label}</Badge></li>;
            })}
          </ul>
        ) : <Empty>No fines on this van.</Empty>}
      </Card>

      <Card title="Van details">
        <dl className="mb-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          {(Object.keys(DOC_LABEL) as (keyof typeof DOC_LABEL)[]).map((k) => van.docs[k] && <div key={k}><dt className="text-mute">{DOC_LABEL[k]}</dt><dd>{dateOnly(van.docs[k]!)}</dd></div>)}
        </dl>
        <VanForm van={van} drivers={drivers} today={today} />
        {owner && <div className="mt-4"><ActButton action={removeVan.bind(null, van.id)} className={btnDanger} confirm={`Remove ${van.reg}? Its garage visits go too; money already spent stays in running costs.`} onDone="/r/vans">Sold / no longer ours</ActButton></div>}
      </Card>
    </div>
  );
}
