// Supplier manager: who's on what right now — each picker's and driver's orders, tap through to any of them.
// The manager can add staff here, and take off someone with no work on record yet (a typo, someone who never started).
import Link from "next/link";
import { ROLE_LABEL } from "@/lib/auth";
import type { Db } from "@/lib/types";
import { hasHistory, teamToday } from "@/lib/biz/staff";
import { removeStaff } from "@/lib/biz/staff-actions";
import { Card } from "@/components/ui";
import { ActButton } from "@/components/ActButton";
import { AddStaff } from "@/components/biz/team/AddStaff";

const chip = (o: { id: string }, tone: string) => <Link key={o.id} href={`/s/orders/${o.id}`} className={`inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-semibold ${tone}`}>{o.id}</Link>;

export function TeamTodayCard({ db, supplierId, className = "", canEdit = false }: { db: Db; supplierId: string; className?: string; canEdit?: boolean }) {
  const team = teamToday(db, supplierId);
  const open = db.orders.filter((o) => o.supplierId === supplierId);
  const noPicker = open.filter((o) => (o.status === "accepted" || o.status === "picking") && !o.pickerId);
  const noDriver = open.filter((o) => o.status === "ready" && o.fulfilment === "delivery" && !o.driverId);
  return (
    <Card title="Team today — who's on what" className={className}>
      <ul className="-mx-4 divide-y divide-edge/60">
        {team.map((m) => {
          const busy = m.picking.length + m.toPick.length + m.toLoad.length + m.onRoad.length;
          return (
            <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5">
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-tint text-xs font-bold text-brand">{m.name.split(" ").map((x) => x[0]).join("")}</span>
              <span className="min-w-0 basis-40"><b className="block truncate">{m.name}</b><span className="text-xs text-mute">{ROLE_LABEL[m.role]}</span></span>
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-xs">
                {!busy && <span className="text-mute">Free — nothing assigned</span>}
                {m.picking.length > 0 && <><span className="text-mute">Picking</span>{m.picking.map((o) => chip(o, "bg-warn-tint text-warn"))}</>}
                {m.toPick.length > 0 && <><span className="text-mute">Next to pick</span>{m.toPick.map((o) => chip(o, "bg-slate-100 text-slate-800"))}</>}
                {m.toLoad.length > 0 && <><span className="text-mute">To load</span>{m.toLoad.map((o) => chip(o, "bg-warn-tint text-warn"))}</>}
                {m.onRoad.length > 0 && <><span className="text-mute">On the road</span>{m.onRoad.map((o) => chip(o, "bg-good-tint text-good"))}</>}
              </span>
              {canEdit && !busy && !hasHistory(db, m.id) && (
                <ActButton action={removeStaff.bind(null, m.id)} confirm={`Take ${m.name} off the team?`} className="inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-semibold text-bad hover:underline">Remove</ActButton>
              )}
            </li>
          );
        })}
      </ul>
      {(noPicker.length > 0 || noDriver.length > 0) && (
        <p className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-edge pt-3 text-xs">
          <b>Nobody named yet:</b>
          {noPicker.map((o) => chip(o, "bg-bad-tint text-bad"))}{noDriver.map((o) => chip(o, "bg-bad-tint text-bad"))}
          <span className="text-mute">— open one and pick who&apos;s doing it</span>
        </p>
      )}
      {canEdit && <AddStaff />}
    </Card>
  );
}
