// One order, seen from either side. Server component; interactive bits are small client components.
import Link from "next/link";
import type { Me } from "@/lib/auth";
import type { Order } from "@/lib/types";
import { allocate, effectiveLines, lineTotal, orderValue, pickBlocker, RESERVING, STATUS_LABEL } from "@/lib/engine";
import { productOf, userName } from "@/lib/views";
import { dayLabel, gbp, num, units, when, WINDOW } from "@/lib/format";
import { Badge, Card, StatusBadge, btnDanger, btnGhost } from "./ui";
import { ActButton } from "./ActButton";
import { moveOrder, decideSub } from "@/lib/actions";
import { PickLine, SubForm, DeliverForm, CancelForm, ReceiptForm, ResolveForm, MessageForm, DispatchForm } from "./OrderForms";

const STEPS = ["submitted", "accepted", "picking", "ready", "dispatched", "delivered"] as const;

export function OrderDetail({ me, order: o }: { me: Me; order: Order }) {
  const { db, user, org } = me;
  const side = org.kind as "roofer" | "supplier";
  const roofer = db.orgs.find((x) => x.id === o.rooferId)!;
  const supplier = db.orgs.find((x) => x.id === o.supplierId)!;
  const role = user.role;
  const canManage = side === "supplier" && (role === "manager" || role === "counter");
  const canPick = side === "supplier" && role !== "driver";
  const steps = o.fulfilment === "collect" ? (["submitted", "accepted", "picking", "ready", "collected"] as const) : STEPS;
  const at = steps.indexOf(o.status as never);
  const blocker = o.status === "picking" ? pickBlocker(o) : null;
  const products = db.products.filter((p) => p.supplierId === o.supplierId && p.active);
  const cover = RESERVING.includes(o.status) ? allocate(db, o.supplierId).lines : null;
  const coverNote = (i: number, sku: string) => {
    const c = cover?.get(`${o.id}|${i}|${sku}`);
    if (!c || (!c.incoming.length && !c.uncovered)) return null;
    const due = c.incoming.filter((x) => !x.draft).map((x) => x.eta).filter(Boolean).sort().at(-1);
    if (side === "roofer") return c.uncovered || c.incoming.some((x) => x.draft) ? `Waiting for stock — ${c.fromStock} in the yard now, the rest being ordered` : `Waiting for stock — ${c.fromStock} in the yard now, rest due ~${due}`;
    return [c.fromStock ? `${c.fromStock} from yard` : "", ...c.incoming.map((x) => `${x.qty} on ${x.poId}${x.draft ? " (draft — approve)" : ` due ${x.eta}`}`), c.uncovered ? `${c.uncovered} NOT ORDERED from manufacturer` : ""].filter(Boolean).join(" · ");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={side === "supplier" ? "/s/orders" : "/r/orders"} className="inline-flex min-h-10 items-center text-sm text-brand">← Orders</Link>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-bold">{o.id} <StatusBadge s={o.status} /></h1>
          <p className="text-mute">
            {side === "supplier" ? <span className="font-semibold" style={{ color: roofer.color }}>{roofer.name}</span> : supplier.name} · {o.jobRef}
          </p>
        </div>
        <div className="text-right">
          <div className="text-xl font-semibold tabular">{gbp(orderValue(o, db.products))}</div>
          <div className="text-xs text-mute">ex VAT · trade</div>
        </div>
      </div>

      {o.status !== "cancelled" && (
        <ol className="grid overflow-hidden rounded-xl border border-edge bg-card text-[11px] font-medium leading-tight sm:text-xs" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
          {steps.map((s, i) => (
            <li key={s} className={`flex items-center justify-center px-1 py-2 text-center ${i <= at ? "bg-brand text-white" : "text-mute"} ${i ? "border-l border-white/30" : ""}`}>
              {STATUS_LABEL[s]}
            </li>
          ))}
        </ol>
      )}

      {o.issue?.open && (
        <div className="rounded-xl border border-red-200 bg-bad-tint p-4">
          <div className="font-semibold text-bad">Problem reported {when(o.issue.at)}</div>
          <p className="text-sm">{o.issue.text}</p>
          {canManage && <div className="mt-3"><ResolveForm id={o.id} /></div>}
        </div>
      )}
      {o.issue && !o.issue.open && <div className="rounded-xl border border-green-200 bg-good-tint p-3 text-sm"><b>Resolved:</b> {o.issue.resolution}</div>}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <Card title={o.status === "picking" && side === "supplier" ? "Pick list — tick each line as it's put aside" : "Items"}>
            <ul className="-mx-4 divide-y divide-edge">
              {o.lines.map((l, i) => {
                const p = productOf(db, o.supplierId, l.sku);
                const total = lineTotal(l);
                return (
                  <li key={i} className="px-4 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium">{p?.name ?? l.sku}</div>
                        <div className="text-xs text-mute"><span className="font-mono font-semibold text-ink">{l.sku}</span>{side === "supplier" && p ? ` · ${p.location}` : ""}</div>
                      </div>
                      <div className="text-right tabular">
                        <div className="font-semibold">{units(l.qty, p?.unit)}</div>
                        {l.picked !== undefined && <div className={`text-xs ${l.picked < l.qty ? "text-warn" : "text-good"}`}>{l.picked < l.qty ? `Picked ${num(l.picked)} — short` : "✓ Picked"}</div>}
                        {l.received !== undefined && l.received !== total && <div className="text-xs text-bad">Received {num(l.received)}</div>}
                      </div>
                    </div>
                    {l.shortReason && <p className="mt-1 text-sm text-warn">Short: {l.shortReason}</p>}
                    {effectiveLines(l).map((e) => { const n = coverNote(i, e.sku); return n ? <p key={e.sku} className="mt-1 rounded bg-blue-50 px-2 py-1 text-xs text-blue-900">📦 {n}</p> : null; })}
                    {l.sub && (
                      <div className={`mt-2 rounded-lg p-2.5 text-sm ${l.sub.status === "proposed" ? "bg-warn-tint" : l.sub.status === "approved" ? "bg-good-tint" : "bg-slate-100"}`}>
                        <div><b>Substitute {l.sub.status}:</b> {num(l.sub.qty)} × {productOf(db, o.supplierId, l.sub.sku)?.name}</div>
                        {l.sub.note && <div className="text-mute">“{l.sub.note}”</div>}
                        {l.sub.status === "proposed" && side === "roofer" && (
                          <div className="mt-2 flex gap-2">
                            <ActButton action={decideSub.bind(null, o.id, i, true)}>Approve</ActButton>
                            <ActButton action={decideSub.bind(null, o.id, i, false)} className={btnDanger}>Decline</ActButton>
                          </div>
                        )}
                      </div>
                    )}
                    {side === "supplier" && o.status === "picking" && canPick && <PickLine id={o.id} idx={i} qty={l.qty} picked={l.picked} reason={l.shortReason} />}
                    {side === "supplier" && ["accepted", "picking"].includes(o.status) && canPick && !l.sub && (
                      <SubForm id={o.id} idx={i} options={products.filter((x) => x.sku !== l.sku && x.category === p?.category).map((x) => ({ sku: x.sku, name: x.name }))} />
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card title="History & messages">
            <ol className="space-y-3">
              {[...o.events].reverse().map((e, i) => (
                <li key={i} className="flex gap-3 text-sm">
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${e.kind === "message" ? "bg-blue-500" : e.kind === "issue" || e.kind === "short" ? "bg-bad" : "bg-brand"}`} />
                  <div>
                    <div className={e.kind === "message" ? "rounded-lg bg-blue-50 px-3 py-2" : ""}>{e.text}</div>
                    <div className="text-xs text-mute">{userName(db, e.by)} · {when(e.at)}</div>
                  </div>
                </li>
              ))}
            </ol>
            {o.status !== "cancelled" && <div className="mt-4"><MessageForm id={o.id} /></div>}
          </Card>
        </div>

        <div className="order-first min-w-0 space-y-5 lg:order-none">
          <Card title="Next step">
            <NextStep me={me} o={o} blocker={blocker} canManage={canManage} canPick={canPick} />
          </Card>
          <Card title="Details">
            <dl className="space-y-2 text-sm">
              <Row k="Needed">{["delivered", "collected", "cancelled"].includes(o.status) ? new Date(`${o.neededBy}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : dayLabel(o.neededBy)} · {WINDOW[o.window]}</Row>
              <Row k={o.fulfilment === "collect" ? "Collection" : "Deliver to"}>{o.siteAddress}</Row>
              {o.van && <Row k="Van">{o.van}</Row>}
              {o.podName && <Row k="Received by">{o.podName}{o.podAt ? ` · ${when(o.podAt)}` : ""}</Row>}
              {o.podPhoto && (
                <Row k="Photo proof">
                  <a href={`/api/pod/${o.id}`} target="_blank" rel="noopener" className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/pod/${o.id}`} alt={`Proof of delivery for ${o.id}`} className="h-32 w-32 rounded-lg object-cover ring-1 ring-edge" />
                  </a>
                </Row>
              )}
              <Row k="Placed">{when(o.createdAt)} by {userName(db, o.placedBy)} {o.channel !== "app" && <Badge>{o.channel}</Badge>}</Row>
              {o.notes && <Row k="Notes">{o.notes}</Row>}
              {o.receipt && <Row k="Checked in">{o.receipt.allGood ? "All correct" : "Problem reported"} · {when(o.receipt.at)}</Row>}
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
}

const Row = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <div className="grid grid-cols-[7.5rem_1fr] gap-2"><dt className="text-mute">{k}</dt><dd>{children}</dd></div>
);

function NextStep({ me, o, blocker, canManage, canPick }: { me: Me; o: Order; blocker: string | null; canManage: boolean; canPick: boolean }) {
  const side = me.org.kind;
  const role = me.user.role;
  const cancel = <CancelForm id={o.id} />;
  if (side === "roofer") {
    if (o.status === "submitted" || o.status === "accepted") return <div className="space-y-3 text-sm"><p>{o.status === "submitted" ? "Waiting for the supplier to accept." : "Accepted. The yard will pick it next."}</p>{cancel}</div>;
    if ((o.status === "delivered" || o.status === "collected") && !o.receipt) return <ReceiptForm id={o.id} lines={o.lines.map((l) => ({ name: `${productOf(me.db, o.supplierId, l.sku)?.name ?? l.sku}${l.sub?.status === "approved" ? ` + ${productOf(me.db, o.supplierId, l.sub.sku)?.name}` : ""}`, qty: lineTotal(l) }))} />;
    if (o.lines.some((l) => l.sub?.status === "proposed")) return <p className="text-sm font-medium text-warn">The supplier offered a substitute. Approve or decline it in the item list.</p>;
    return <p className="text-sm text-mute">{o.status === "cancelled" ? "Cancelled." : o.receipt ? "All done." : `${STATUS_LABEL[o.status]}. You'll be notified at every step.`}</p>;
  }
  switch (o.status) {
    case "submitted":
      return canManage ? <div className="space-y-3"><ActButton action={moveOrder.bind(null, o.id, "accepted", {})}>Accept order</ActButton>{cancel}</div> : <p className="text-sm text-mute">Waiting for the counter to accept.</p>;
    case "accepted":
      return canPick ? <div className="space-y-3"><ActButton action={moveOrder.bind(null, o.id, "picking", {})}>Start picking</ActButton>{canManage && cancel}</div> : <p className="text-sm text-mute">Waiting for the yard.</p>;
    case "picking":
      return canPick ? (
        <div className="space-y-2">
          {blocker && <p className="text-sm text-warn">{blocker}</p>}
          <ActButton action={moveOrder.bind(null, o.id, "ready", {})}>{o.fulfilment === "collect" ? "Ready for collection" : "Picked — ready to load"}</ActButton>
        </div>
      ) : <p className="text-sm text-mute">Being picked.</p>;
    case "ready":
      if (o.fulfilment === "collect") return role !== "driver" ? <ActButton action={moveOrder.bind(null, o.id, "collected", {})}>Handed over — collected</ActButton> : <p className="text-sm text-mute">Waiting for collection.</p>;
      return <DispatchForm id={o.id} />;
    case "dispatched":
      return canManage || role === "driver" ? <DeliverForm id={o.id} /> : <p className="text-sm text-mute">On the van.</p>;
    default:
      return <p className="text-sm text-mute">{o.status === "cancelled" ? "Cancelled." : o.receipt ? (o.receipt.allGood ? "Roofer checked it in: all correct." : "Roofer reported a problem.") : "Waiting for the roofer to check it in on site."}</p>;
  }
}

export const linkBtn = btnGhost;
