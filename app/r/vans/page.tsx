import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { deadlineText, fleetAlerts, licenceState, vanDeadlines, VEHICLE_STATUS } from "@/lib/biz/fleet";
import { expiryText } from "@/lib/biz/safety";
import { clock, dateOnly, ymd } from "@/lib/format";
import { Badge, Card, Empty, Stat } from "@/components/ui";
import { LicenceForm, VanForm } from "@/components/biz/fleet/FleetForms";

export const metadata = { title: "Vans" };

export default async function VansPage() {
  const { db, org } = await requireMe("roofer", ["owner", "office"]);
  const now = clock();
  const today = ymd(now);
  const vans = db.vehicles.filter((v) => v.rooferId === org.id).sort((a, b) => a.reg.localeCompare(b.reg));
  const workers = new Map(db.workers.filter((w) => w.rooferId === org.id).map((w) => [w.id, w]));
  const drivers = [...workers.values()].filter((w) => w.active && w.drives).sort((a, b) => a.name.localeCompare(b.name));
  const alerts = fleetAlerts(db, org.id, now);
  const onRoad = vans.filter((v) => v.status === "in_use").length;
  const inGarage = vans.filter((v) => v.status === "in_garage").length;
  const openFines = db.fines.filter((f) => f.rooferId === org.id && (f.status === "to_name" || f.status === "named" || f.status === "appealed")).length;
  const booked = db.vanServices.filter((s) => s.rooferId === org.id && s.status !== "done").sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Vans</h1>
        <p className="text-mute">MOT, tax, insurance and servicing for every van, with a warning 30 days before anything runs out.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Vans" value={vans.length} sub={`${onRoad} on the road`} />
        <Stat label="In the garage" value={inGarage} tone={inGarage ? "warn" : undefined} />
        <Stat label="Need sorting" value={alerts.filter((a) => a.href.startsWith("/r/vans")).length} tone={alerts.some((a) => a.level === "warning" && a.href.startsWith("/r/vans")) ? "bad" : undefined} sub="MOT, tax, insurance, service" />
        <Stat label="Open fines" value={openFines} tone={openFines ? "warn" : undefined} href="/r/fines" />
      </div>

      {alerts.length > 0 && (
        <Card title="Needs sorting">
          <ul className="space-y-1 text-sm">
            {alerts.slice(0, 12).map((a, i) => <li key={i}><Link href={a.href} className={`inline-flex min-h-10 items-center ${a.level === "warning" ? "font-medium text-bad" : "text-brand"}`}>{a.text}</Link></li>)}
          </ul>
        </Card>
      )}

      <Card title={`Your vans (${vans.length})`}>
        {vans.length ? (
          <ul className="divide-y divide-edge">
            {vans.map((v) => {
              const st = VEHICLE_STATUS[v.status];
              const next = vanDeadlines(v, now);
              const bad = next.filter((d) => d.e.state !== "ok");
              const driver = v.driverId ? workers.get(v.driverId) : undefined;
              return (
                <li key={v.id} className="py-3 first:pt-0 last:pb-0">
                  <Link href={`/r/vans/${v.id}`} className="block rounded-lg hover:bg-slate-50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="rounded border border-amber-400 bg-amber-300 px-1.5 py-0.5 font-mono text-sm font-bold tracking-wider text-black">{v.reg}</span>
                        <span className="ml-2 font-semibold">{v.make} {v.model}</span>
                      </div>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </div>
                    <div className="mt-1 text-sm text-mute">{v.mileage.toLocaleString("en-GB")} miles{driver ? ` · ${driver.name}` : ""}</div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {bad.length ? bad.map((d, i) => <Badge key={i} tone={d.e.state === "expired" ? "red" : "amber"}>{deadlineText(d)}</Badge>) : <Badge tone="green">All in date</Badge>}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : <Empty>No vans yet. Add your first one below.</Empty>}
      </Card>

      {booked.length > 0 && (
        <Card title="Booked in at the garage">
          <ul className="space-y-2 text-sm">
            {booked.map((s) => {
              const v = vans.find((x) => x.id === s.vehicleId);
              return <li key={s.id}><Link href={`/r/vans/${s.vehicleId}`} className="inline-flex min-h-10 flex-wrap items-center gap-2"><b className="font-mono">{v?.reg}</b> {s.description} · {s.garage} · {dateOnly(s.date)} {s.status === "in" ? <Badge tone="red">In now</Badge> : s.date < today ? <Badge tone="amber">Was due {dateOnly(s.date)}</Badge> : null}</Link></li>;
            })}
          </ul>
        </Card>
      )}

      <section id="drivers" className="scroll-mt-20">
        <Card title="Drivers and licences">
          <p className="mb-2 text-sm text-mute">Who&apos;s allowed to drive the vans. Check each licence with the DVLA every 6 months; 12 points means a ban.</p>
          <ul className="divide-y divide-edge">
            {[...workers.values()].filter((w) => w.active).sort((a, b) => Number(!!b.drives) - Number(!!a.drives) || a.name.localeCompare(b.name)).map((w) => {
              const l = licenceState(w, now);
              return (
                <li key={w.id} className="py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{w.name} <span className="text-sm font-normal text-mute">· {w.trade}</span></span>
                    <span className="flex flex-wrap gap-1.5">
                      {!l ? <Badge>Doesn&apos;t drive</Badge> : (
                        <>
                          {l.e ? <Badge tone={l.e.state === "expired" ? "red" : l.e.state === "soon" ? "amber" : "green"}>{l.e.state === "ok" ? `Licence to ${dateOnly(w.licence!.expires!)}` : `Licence ${expiryText(l.e)}`}</Badge> : <Badge tone="amber">No licence expiry</Badge>}
                          <Badge tone={l.points >= 9 ? "red" : l.points >= 6 ? "amber" : "gray"}>{l.points} point{l.points === 1 ? "" : "s"}</Badge>
                          {l.checkDue && <Badge tone="amber">DVLA check due</Badge>}
                        </>
                      )}
                    </span>
                  </div>
                  <LicenceForm worker={{ id: w.id, drives: w.drives, licence: w.licence }} />
                </li>
              );
            })}
          </ul>
        </Card>
      </section>

      <Card title="Add a van"><VanForm drivers={drivers.map((d) => ({ id: d.id, name: d.name }))} today={today} /></Card>
    </div>
  );
}
