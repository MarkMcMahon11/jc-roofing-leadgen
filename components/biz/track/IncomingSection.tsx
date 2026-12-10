import Link from "next/link";
import type { Db, Org, Role } from "@/lib/types";
import { allocate, waitingOrders } from "@/lib/engine";
import { productOf } from "@/lib/views";
import { clock, dayLabel, num, ymd } from "@/lib/format";
import { Badge, Card, Empty, Stat } from "@/components/ui";
import { ReceiveForm } from "@/components/ReceiveForm";
import { Disclosure } from "@/components/Disclosure";
import { inboundStage, manufacturerOf, STAGE_LABEL } from "@/lib/biz/manufacturers";

/** Lorries coming in from manufacturers: what's on the way, what it's reserved for, and booking it in when it arrives. */
export function IncomingSection({ db, org, role, myName, tracker }: { db: Db; org: Org; role: Role; myName?: string; tracker?: React.ReactNode }) {
  const canBookIn = role === "manager" || role === "counter" || role === "yard";
  const today = ymd(clock());
  const weekOut = ymd(clock() + 7 * 86_400_000);
  const sent = db.purchaseOrders.filter((p) => p.supplierId === org.id && p.status === "sent").sort((a, b) => (a.expectedAt ?? "").localeCompare(b.expectedAt ?? ""));
  const drafts = db.purchaseOrders.filter((p) => p.supplierId === org.id && p.status === "draft");
  const { poAlloc } = allocate(db, org.id);
  const waiting = waitingOrders(db, org.id);
  const roofer = (id: string) => db.orgs.find((o) => o.id === id);
  const units = sent.reduce((s, p) => s + p.lines.reduce((t, l) => t + l.qty, 0), 0);
  const uncovered = [...waiting.values()].flat().filter((w) => w.uncovered > 0).length;
  // Get the yard ready: everything on the road or due in by tomorrow, by the bay it goes to.
  const tomorrow = ymd(clock() + 86_400_000);
  const soon = sent.filter((p) => p.stage === "on_the_way" || (p.expectedAt ?? "9") <= tomorrow);
  const bays = new Map<string, { qty: number; unit: string; name: string; po: string; vendor: string; reserved: number }[]>();
  for (const p of soon) for (const l of p.lines) {
    const prod = productOf(db, org.id, l.sku);
    const bay = prod?.location || "No bay set";
    const reserved = (poAlloc.get(`${p.id}|${l.sku}`) ?? []).reduce((s, a) => s + a.qty, 0);
    bays.set(bay, [...(bays.get(bay) ?? []), { qty: l.qty, unit: prod?.unit ?? "", name: prod?.name ?? l.sku, po: p.id, vendor: manufacturerOf(p.vendor)?.name ?? p.vendor, reserved }]);
  }
  return (
    <>
      <h2 className="mb-1 text-xl font-bold">Coming in from manufacturers</h2>
      <p className="mb-4 max-w-3xl text-sm text-mute">Everything ordered from manufacturers and on its way. Roofers&apos; orders that are waiting for stock are reserved against these deliveries first come, first served, so when the lorry is booked in they&apos;re ready to pick and deliver. When a lorry arrives, open <b>Book it in</b> on its card and count what came off.</p>
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Deliveries on the way" value={sent.length} sub={`${num(units)} units`} />
        <Stat label="Due this week" value={sent.filter((p) => p.stage === "on_the_way" || (p.expectedAt ?? "9") <= weekOut).length} />
        <Stat label="Orders waiting on stock" value={waiting.size} tone={waiting.size ? "warn" : "good"} />
        <Stat label="Not covered by any delivery" value={uncovered} tone={uncovered ? "bad" : "good"} sub={drafts.length ? `${drafts.length} draft PO(s) to approve` : undefined} href={drafts.length ? "/s/reorder" : undefined} />
      </div>

      {tracker && <div className="mb-5">{tracker}</div>}
      {bays.size > 0 && (
        <Card title={`Get the yard ready — ${soon.length} deliver${soon.length === 1 ? "y" : "ies"} on the road or due by tomorrow`} className="mb-5">
          <p className="-mt-1 mb-2 text-sm text-mute">Clear space in these bays. Anything reserved for a roofer can go straight to their pick area when it&apos;s booked in.</p>
          <ul className="-mx-4 divide-y divide-edge text-sm">
            {[...bays].sort(([a], [b]) => a.localeCompare(b)).map(([bay, items]) => (
              <li key={bay} className="flex flex-wrap gap-3 px-4 py-2">
                <span className="w-24 shrink-0 font-semibold">{bay}</span>
                <ul className="min-w-0 flex-1 space-y-0.5">
                  {items.map((i, k) => <li key={k}><b className="tabular">{num(i.qty)} {i.unit}{i.qty === 1 ? "" : "s"}</b> {i.name} <span className="text-mute">· {i.po} {i.vendor}{i.reserved ? ` · ${num(i.reserved)} reserved for roofers` : ""}</span></li>)}
                </ul>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="space-y-5">
        {sent.length ? sent.map((po) => {
          const late = (po.expectedAt ?? "9") < today;
          return (
            <Card key={po.id} title={<span className="flex flex-wrap items-center gap-2">{po.id} · {manufacturerOf(po.vendor)?.name ?? po.vendor} <Badge tone={po.stage === "on_the_way" ? "amber" : po.stage === "confirmed" ? "teal" : "gray"}>{po.stage === "on_the_way" ? "🚛 " : ""}{STAGE_LABEL[inboundStage(po)]}</Badge> {late ? <Badge tone="red">Overdue · was due {po.expectedAt}</Badge> : <Badge tone="blue">Due {po.expectedAt ? dayLabel(po.expectedAt) : "—"}</Badge>}</span>}>
              <ul className="-mx-4 divide-y divide-edge">
                {po.lines.map((l) => {
                  const p = productOf(db, org.id, l.sku);
                  const alloc = poAlloc.get(`${po.id}|${l.sku}`) ?? [];
                  const reserved = alloc.reduce((s, a) => s + a.qty, 0);
                  return (
                    <li key={l.sku} className="flex flex-wrap items-start gap-3 px-4 py-3">
                      <span className="whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs font-semibold text-white">{l.sku}</span>
                      <div className="min-w-[10rem] flex-1">
                        <div className="font-medium">{p?.name ?? l.sku}</div>
                        {alloc.length > 0 ? (
                          <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
                            {alloc.map((a) => { const r = roofer(a.rooferId); return <Link key={a.orderId} href={`/s/orders/${a.orderId}`} className="rounded-full px-2 py-0.5 font-medium text-white" style={{ background: r?.color }}>{num(a.qty)} for {a.orderId} · {r?.short}</Link>; })}
                          </div>
                        ) : <div className="text-xs text-mute">Not reserved yet — all goes to yard stock</div>}
                      </div>
                      <div className="basis-full text-sm tabular sm:basis-auto sm:text-right">
                        <div className="font-semibold">{num(l.qty)} coming</div>
                        <div className="text-mute">{num(reserved)} reserved · {num(l.qty - reserved)} free</div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {canBookIn && (
                <Disclosure className="mt-3" summary={<span className="font-semibold text-brand">📦 Lorry arrived? Book it in</span>}>
                  <p className="mb-2 text-xs text-mute">Count what came off and enter it, then sign for it. Stock updates straight away, waiting roofer orders are told it&apos;s here, short deliveries are flagged to the manager, and the signed record goes in Records.</p>
                  <ReceiveForm id={po.id} vendor={po.vendor} haulier={po.haulier} myName={myName ?? ""} yard={org.short} lines={po.lines.map((l) => ({ name: productOf(db, org.id, l.sku)?.name ?? l.sku, qty: l.qty }))} />
                </Disclosure>
              )}
            </Card>
          );
        }) : <Card><Empty>Nothing on its way from manufacturers. Approve draft purchase orders on the Reorder page.</Empty></Card>}

        <Card title={`Roofer orders waiting on stock (${waiting.size})`}>
          {waiting.size ? (
            <ul className="-mx-4 divide-y divide-edge text-sm">
              {[...waiting].map(([orderId, ws]) => {
                const o = db.orders.find((x) => x.id === orderId)!;
                const r = roofer(o.rooferId);
                return (
                  <li key={orderId} className="px-4 py-3">
                    <Link href={`/s/orders/${orderId}`} className="font-semibold">{orderId} <span style={{ color: r?.color }}>{r?.short}</span></Link> <span className="text-mute">· needed {dayLabel(o.neededBy)}</span>
                    <ul className="mt-1 space-y-0.5">
                      {ws.map((w) => (
                        <li key={w.sku}>
                          {num(w.short)} × {productOf(db, org.id, w.sku)?.name}:{" "}
                          {w.incoming.map((i) => <span key={i.poId} className="mr-1">{num(i.qty)} on {i.poId}{i.draft ? " (draft — approve it)" : i.eta ? `, due ${i.eta}` : ""}</span>)}
                          {w.uncovered > 0 && <Badge tone="red">{num(w.uncovered)} not ordered from the manufacturer yet</Badge>}
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ul>
          ) : <Empty>Every open order can be filled from the yard.</Empty>}
        </Card>
      </div>
    </>
  );
}
