// One order, seen from either side. Server component; interactive bits are small client components.
import Link from "next/link";
import type { Me } from "@/lib/auth";
import type { Order } from "@/lib/types";
import { allocate, effectiveLines, lineTotal, orderValue, pickBlocker, RESERVING, STATUS_LABEL } from "@/lib/engine";
import { productOf, userName } from "@/lib/views";
import { dateOnly, dayLabel, gbp, num, orderedAtFull, units, when, WINDOW } from "@/lib/format";
import { Badge, Card, StatusBadge, btnDanger, btnGhost } from "./ui";
import { ActButton } from "./ActButton";
import { moveOrder, decideSub } from "@/lib/actions";
import { seesMoney } from "@/lib/biz/common";
import { dealCredits } from "@/lib/biz/posts";
import { PickLine, SubForm, DeliverForm, CollectForm, CancelForm, ReceiptForm, ResolveForm, MessageForm, DispatchForm } from "./OrderForms";
import { SignoffView } from "./SignoffView";
import { StepBar } from "./StepBar";
import { AssignStaff } from "./AssignStaff";
import { ApproveRoofReceipt, ReceiveOnSiteForm } from "./ReceiveOnSite";
import { ROLE_LABEL } from "@/lib/auth";
import { Disclosure, Facts } from "./Disclosure";
import { itemInfo, placedBy, stepInfos } from "@/lib/order-info";
import { milesBetween, milesLabel } from "@/lib/geo";
import { describeCode, fetchForecast, forecastTown, riskFor } from "@/lib/biz/weather";
import { clock } from "@/lib/format";
import { trackedDeliveries } from "@/lib/biz/tracking";
import { Tracker } from "./biz/track/Tracker";

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const STEPS = ["submitted", "accepted", "picking", "ready", "dispatched", "delivered"] as const;

export async function OrderDetail({ me, order: o }: { me: Me; order: Order }) {
  const { db, user, org } = me;
  const side = org.kind as "roofer" | "supplier";
  const roofer = db.orgs.find((x) => x.id === o.rooferId)!;
  const supplier = db.orgs.find((x) => x.id === o.supplierId)!;
  const role = user.role;
  const canManage = side === "supplier" && (role === "manager" || role === "counter");
  const canPick = side === "supplier" && role !== "driver";
  const steps = o.fulfilment === "collect" ? (["submitted", "accepted", "picking", "ready", "collected"] as const) : STEPS;
  const blocker = o.status === "picking" ? pickBlocker(o) : null;
  const products = db.products.filter((p) => p.supplierId === o.supplierId && p.active);
  const cover = RESERVING.includes(o.status) ? allocate(db, o.supplierId).lines : null;
  const now = clock();
  const value = orderValue(o, db.products);
  const cash = seesMoney(role); // money is the owner's only (roofer owner / supplier manager)
  const siteTown = o.fulfilment === "collect" ? supplier.town : (o.siteAddress.split(",").pop() ?? "").trim() || roofer.town;
  const miles = milesBetween(supplier.town, siteTown);
  // Weather at the site on the day it's needed (shown when "Needed" is opened); never blocks the page if unavailable.
  let wx: { label: string; rain: number; prob: number; gust: number; risk: string } | null = null;
  if (!["delivered", "collected", "cancelled"].includes(o.status)) {
    try {
      const f = await fetchForecast(forecastTown(siteTown, roofer.town));
      const d = f?.days.find((x) => x.date === o.neededBy);
      if (d) { const r = riskFor(d); wx = { label: describeCode(d.code).label, rain: d.rainMm, prob: d.rainProb, gust: d.gustMph, risk: r.level === "ok" ? "Fine for deliveries and roof work" : r.reason }; }
    } catch { /* forecast unavailable */ }
  }
  const job = o.jobId ? db.jobs.find((j) => j.id === o.jobId) : undefined;
  const track = o.fulfilment === "delivery" && ["ready", "dispatched", "delivered"].includes(o.status) ? (await trackedDeliveries(db, { orderId: o.id }, now))[0] : undefined;
  const who = placedBy(db, o);
  const sameSite = db.orders.filter((x) => x.id !== o.id && x.siteAddress === o.siteAddress && x.rooferId === o.rooferId && RESERVING.concat(["dispatched"]).includes(x.status));
  const coverNote = (i: number, sku: string) => {
    const c = cover?.get(`${o.id}|${i}|${sku}`);
    if (!c || (!c.incoming.length && !c.uncovered)) return null;
    const due = c.incoming.filter((x) => !x.draft).map((x) => x.eta).filter(Boolean).sort().at(-1);
    const road = c.incoming.find((x) => x.onRoad);
    if (side === "roofer") return c.uncovered || c.incoming.some((x) => x.draft) ? `Waiting for stock — ${c.fromStock} in the yard now, the rest being ordered` : `Waiting for stock — ${c.fromStock} in the yard now, rest ${road ? `on the lorry from ${road.vendor} now` : `ordered from ${c.incoming[0]?.vendor ?? "the manufacturer"}`}, due at the yard ~${due}`;
    return [c.fromStock ? `${c.fromStock} from yard` : "", ...c.incoming.map((x) => `${x.qty} on ${x.poId}${x.vendor ? ` (${x.vendor})` : ""}${x.draft ? " (draft — approve)" : x.onRoad ? ` on the road, due ${x.eta}` : ` due ${x.eta}`}`), c.uncovered ? `${c.uncovered} NOT ORDERED from manufacturer` : ""].filter(Boolean).join(" · ");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={side === "supplier" ? "/s/orders" : "/r/orders"} className="inline-flex min-h-10 items-center text-sm text-brand">← Orders</Link>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-bold">{o.id} <StatusBadge s={o.status} /></h1>
          <p className="text-mute">
            {side === "supplier" ? <span className="font-semibold" style={{ color: roofer.color }}>{roofer.name}</span> : supplier.name} · {side === "roofer" && job ? <Link href={`/r/jobs/${job.id}`} className="font-medium text-brand underline">{o.jobRef}</Link> : o.jobRef}
          </p>
          <p className="mt-1 text-sm"><time dateTime={o.createdAt} className="font-semibold tabular">Ordered {orderedAtFull(o.createdAt)}</time> <span className="text-mute">· by {who.name}{who.company ? ` (${who.company})` : ""}{o.channel !== "app" ? ` · ${o.channel}` : ""}</span></p>
          {(() => {
            // Supplier deals from the Network feed that this order falls under: credited on the monthly statement
            const credits = dealCredits(db, o);
            if (!credits.length) return null;
            const off = Math.round(credits.reduce((t, c) => t + c.amount, 0) * 100) / 100;
            return <p className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-full bg-good-tint px-3 py-1 text-sm font-semibold text-good">🏷️ {[...new Set(credits.map((c) => c.title))].join(", ")}{cash ? `: ${gbp(off)} off` : ""}, credited on the monthly statement</p>;
          })()}
          {side === "roofer" && <Link href={`/r/orders/new?again=${o.id}`} className="mt-2 inline-flex min-h-10 items-center gap-1 rounded-lg bg-amber-500 px-3 text-sm font-semibold text-slate-950 hover:bg-amber-400">🔁 Order again</Link>}
        </div>
        {cash && <Disclosure className="w-full sm:w-72" summary={<div className="text-right"><div className="text-xl font-semibold tabular">{gbp(value)}</div><div className="text-xs text-mute">ex VAT · trade — tap for breakdown</div></div>}>
          <ul className="space-y-1">
            {o.lines.flatMap(effectiveLines).map((e, k) => { const p = productOf(db, o.supplierId, e.sku); return <li key={k} className="flex justify-between gap-2"><span className="min-w-0 truncate">{num(e.qty)} × {p?.name ?? e.sku}</span><span className="shrink-0 tabular">{gbp((p?.price ?? 0) * e.qty)}</span></li>; })}
          </ul>
          <div className="mt-2 border-t border-edge pt-2"><Facts items={[["Subtotal", gbp(value)], ["VAT 20%", gbp(Math.round(value * 20) / 100)], ["Total inc VAT", <b key="t">{gbp(Math.round(value * 120) / 100)}</b>]]} /></div>
        </Disclosure>}
      </div>

      {o.status !== "cancelled" && (<>
        <StepBar steps={stepInfos(db, o, steps)} />
        {side === "supplier" && !["cancelled"].includes(o.status) && (() => {
          const team = db.users.filter((u) => u.orgId === o.supplierId);
          const p = (u: (typeof team)[number]) => ({ id: u.id, name: u.name, role: ROLE_LABEL[u.role] });
          return <div className="mt-3"><AssignStaff orderId={o.id} pickerId={o.pickerId} driverId={o.driverId} pickers={team.filter((u) => ["yard", "manager", "counter"].includes(u.role)).sort((a, b) => Number(b.role === "yard") - Number(a.role === "yard")).map(p)} drivers={team.filter((u) => ["driver", "manager"].includes(u.role)).sort((a, b) => Number(b.role === "driver") - Number(a.role === "driver")).map(p)} canAssign={canManage && !["delivered", "collected"].includes(o.status)} delivery={o.fulfilment === "delivery"} /></div>;
        })()}
      </>)}

      {track && (
        <Card title={o.status === "dispatched" ? "🚚 Where's the van?" : o.status === "ready" ? "Delivery route" : "Delivered"} action={<Link href={side === "supplier" ? "/s/deliveries" : "/r/deliveries"} className="inline-flex min-h-10 items-center text-sm font-semibold text-brand">All deliveries →</Link>}>
          <Tracker initial={[track]} side={side} single />
        </Card>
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
                const info = itemInfo(db, o, l, side, now);
                return (
                  <li key={i} className="px-4 py-3">
                    <Disclosure summary={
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
                    </div>}>
                      <Facts items={[
                        ["Item code", <span key="c" className="font-mono">{l.sku}</span>],
                        ["Category", info.category],
                        ...(cash ? [["Price", `${gbp(info.price)} per ${info.unit}`], ["This line", gbp(info.lineTotal)]] as [string, React.ReactNode][] : []),
                        ...(l.picked !== undefined ? [["Picked", `${num(l.picked)}${l.pickedBy ? ` by ${userName(db, l.pickedBy)}` : ""}`] as [string, React.ReactNode]] : []),
                        ...(info.supplierStock ? [
                          ["In the yard", `${num(info.supplierStock.inYard)} (bay ${info.supplierStock.bay})`],
                          ["Promised to orders", num(info.supplierStock.reserved)],
                          ["Left to sell", <span key="l" className={info.supplierStock.left <= 0 ? "text-bad" : ""}>{num(info.supplierStock.left)}</span>],
                          ["On the way", info.supplierStock.onOrder ? num(info.supplierStock.onOrder) : info.supplierStock.drafted ? `${num(info.supplierStock.drafted)} waiting for approval` : "—"],
                          ["Reorder at", `${num(info.supplierStock.reorderAt)} · selling ~${info.supplierStock.perDay >= 10 ? Math.round(info.supplierStock.perDay) : info.supplierStock.perDay.toFixed(1)}/day`],
                        ] as [string, React.ReactNode][] : []),
                        ...(info.leftHere !== undefined ? [["Left at " + supplier.short, info.leftHere > 0 ? units(info.leftHere, info.unit) : "Out of stock"] as [string, React.ReactNode]] : []),
                      ]} />
                      {info.elsewhere && info.elsewhere.length > 0 && (
                        <div className="mt-2"><div className="text-xs font-semibold uppercase tracking-wide text-mute">Other suppliers</div>
                          <ul className="mt-1 space-y-0.5">{info.elsewhere.map((x) => <li key={x.name} className="flex justify-between gap-2"><span>{x.name}{x.trusted ? " ★" : ""} · {milesLabel(x.miles)}</span><span className="tabular">{cash ? `${gbp(x.price)} · ` : ""}{x.left > 0 ? `${num(x.left)} left` : "out"}</span></li>)}</ul>
                        </div>
                      )}
                      {info.history.length > 0 && (
                        <div className="mt-2"><div className="text-xs font-semibold uppercase tracking-wide text-mute">{side === "roofer" ? "Your" : `${roofer.short}'s`} last orders of this</div>
                          <ul className="mt-1 space-y-0.5">{info.history.map((h) => <li key={h.id}><Link className="text-brand underline" href={`${side === "roofer" ? "/r" : "/s"}/orders/${h.id}`}>{h.id}</Link> · {dateOnly(h.date)} · {num(h.qty)} from {h.supplier}</li>)}</ul>
                        </div>
                      )}
                      <div className="mt-2">{side === "roofer" ? <Link className="font-semibold text-brand" href={`/r/find?q=${encodeURIComponent(l.sku)}&qty=${l.qty}`}>Compare all suppliers →</Link> : <Link className="font-semibold text-brand" href={`/s/stock/${encodeURIComponent(l.sku)}`}>Stock history →</Link>}</div>
                    </Disclosure>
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

          <div id="messages" className="scroll-mt-32" />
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
          <Card title="Next step"><div data-guide={orderGuide(o, side, role, canManage, canPick) ?? undefined} data-guide-p="3">
            <NextStep me={me} o={o} blocker={blocker} canManage={canManage} canPick={canPick} />
            {o.status !== "cancelled" && (
              <Disclosure className="mt-3" summary={<span className="text-sm font-semibold text-brand">What happens from here</span>}>
                <ol className="space-y-1.5">
                  {stepInfos(db, o, steps).map((s) => (
                    <li key={s.key} className="flex gap-2"><span className={`mt-1.5 size-2 shrink-0 rounded-full ${s.state === "done" ? "bg-good" : s.state === "current" ? "bg-amber-500" : "bg-slate-400"}`} /><span><b>{s.label}</b> — {s.state === "todo" ? s.lines[0] : s.headline}{s.state === "todo" && s.lines[1] ? <span className="block text-xs text-mute">{s.lines[1]}</span> : null}</span></li>
                  ))}
                </ol>
                <p className="mt-2 text-xs text-mute">Questions? Use the message box under History — the {side === "roofer" ? `${supplier.short} counter` : `${roofer.short} office`} sees it straight away.</p>
              </Disclosure>
            )}
          </div></Card>
          <Card title="Details">
            <div className="-mx-1 mb-2 space-y-1 text-sm">
              <Disclosure summary={<Row k="Needed">{["delivered", "collected", "cancelled"].includes(o.status) ? dateOnly(o.neededBy) : dayLabel(o.neededBy)} · {WINDOW[o.window]}</Row>}>
                <Facts items={[
                  ["Date", dateOnly(o.neededBy)],
                  ["Time", o.window === "am" ? "Morning (before 12:00)" : o.window === "pm" ? "Afternoon" : "Any time"],
                  ...(wx ? [["Weather at site", `${wx.label} · ${wx.rain} mm (${wx.prob}%) · gusts ${wx.gust} mph`] as [string, React.ReactNode], ["Verdict", wx.risk] as [string, React.ReactNode]] : []),
                ]} />
                <div className="mt-2 flex flex-wrap gap-3">{side === "roofer" ? <><Link className="font-semibold text-brand" href="/r/weather">Weather map →</Link><Link className="font-semibold text-brand" href="/r/schedule">Schedule →</Link></> : <Link className="font-semibold text-brand" href="/s/deliveries">Delivery schedule →</Link>}</div>
              </Disclosure>
              <Disclosure summary={<Row k={o.fulfilment === "collect" ? "Collection" : "Deliver to"}>{o.siteAddress}</Row>}>
                <Facts items={[
                  ...(o.fulfilment === "collect" ? [["Collect from", `${supplier.name.replace(" (demo)", "")}, ${supplier.town}`] as [string, React.ReactNode]] : [["Site", o.siteAddress] as [string, React.ReactNode], ["From the yard", `${milesLabel(miles) || "—"} (${supplier.town})`] as [string, React.ReactNode]]),
                  ["Other open orders here", sameSite.length ? sameSite.map((x) => x.id).join(", ") : "none"],
                ]} />
                <a className="mt-2 inline-flex min-h-10 items-center font-semibold text-brand" target="_blank" rel="noopener" href={`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(`${supplier.town}, Scotland`)}&destination=${encodeURIComponent(o.fulfilment === "collect" ? `${supplier.town}, Scotland` : `${o.siteAddress}, Scotland`)}`}>Directions in Google Maps ↗</a>
              </Disclosure>
            </div>
            <dl className="space-y-2 text-sm">
              {o.van && <Row k="Van">{o.van}</Row>}
              {o.handover && (
                <Row k={o.status === "collected" ? "Collected" : "Signed for"}>
                  <SignoffView s={o.handover} src={`/api/signoff/order/${o.id}`} byName={userName(db, o.handover.by)} record={`/${side === "supplier" ? "s" : "r"}/records/${o.status === "collected" ? "collection" : "delivery"}/${o.id}`} />
                </Row>
              )}
              {!o.handover && o.podName && <Row k="Received by">{o.podName}{o.podAt ? ` · ${when(o.podAt)}` : ""}</Row>}
              {!o.handover && o.podPhoto && (
                <Row k="Photo proof">
                  <a href={`/api/pod/${o.id}`} target="_blank" rel="noopener" className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/pod/${o.id}`} alt={`Proof of delivery for ${o.id}`} className="h-32 w-32 rounded-lg object-cover ring-1 ring-edge" />
                  </a>
                </Row>
              )}
            </dl>
            <div className="-mx-1 mt-2 space-y-1 text-sm">
              <Disclosure summary={<Row k="Placed">{when(o.createdAt)} by {who.name} {o.channel !== "app" && <Badge>{o.channel}</Badge>}</Row>}>
                <Facts items={[
                  ["Person", who.name], ["Role", who.role], ["Company", who.company],
                  ["How", o.channel === "app" ? "Ordered in the app" : `${o.channel[0].toUpperCase()}${o.channel.slice(1)} order, logged by the counter`],
                  ["When", when(o.createdAt)],
                  ...(job && side === "roofer" ? [["For job", <Link key="j" className="text-brand underline" href={`/r/jobs/${job.id}`}>{job.ref} {job.title}</Link>] as [string, React.ReactNode]] : []),
                ]} />
              </Disclosure>
              {o.notes && (
                <Disclosure summary={<Row k="Notes"><span className="line-clamp-2">{o.notes}</span></Row>}>
                  <p className="whitespace-pre-line">{o.notes}</p>
                  <a href="#messages" className="mt-2 inline-flex min-h-10 items-center font-semibold text-brand">Reply in messages ↓</a>
                </Disclosure>
              )}
            </div>
            <dl className="mt-2 space-y-2 text-sm">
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
  const rooferName = me.db.orgs.find((x) => x.id === o.rooferId)?.short ?? "";
  const items = o.lines.map((l) => `${num(lineTotal(l))} × ${productOf(me.db, o.supplierId, l.sku)?.name ?? l.sku}${l.sub?.status === "approved" ? ` + ${productOf(me.db, o.supplierId, l.sub.sku)?.name ?? l.sub.sku}` : ""}`);
  const facts: [string, string][] = [["Order", `${o.id} · ${o.jobRef}`], ["For", rooferName], ...(o.fulfilment === "delivery" ? [["Site", o.siteAddress] as [string, string]] : [])];
  if (side === "roofer") {
    if (o.status === "submitted" || o.status === "accepted") return <div className="space-y-3 text-sm"><p>{o.status === "submitted" ? "Waiting for the supplier to accept." : "Accepted. The yard will pick it next."}</p>{cancel}</div>;
    if ((o.status === "delivered" || o.status === "collected") && !o.receipt) return <ReceiptForm id={o.id} lines={o.lines.map((l) => ({ name: `${productOf(me.db, o.supplierId, l.sku)?.name ?? l.sku}${l.sub?.status === "approved" ? ` + ${productOf(me.db, o.supplierId, l.sub.sku)?.name}` : ""}`, qty: lineTotal(l) }))} />;
    if (o.status === "dispatched" && !o.roofReceived) return <ReceiveOnSiteForm id={o.id} myName={me.user.name} facts={facts} items={items} />;
    if (o.status === "dispatched" && o.roofReceived) return <p className="text-sm"><b className="text-good">✓ You confirmed {o.roofReceived.name} received it at {hhmm(o.roofReceived.at)}.</b> <span className="text-mute">Waiting for the supplier to sign it off — nothing more to do.</span></p>;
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
      if (o.fulfilment === "collect") return role !== "driver" ? <CollectForm id={o.id} facts={facts} items={items} /> : <p className="text-sm text-mute">Waiting for collection.</p>;
      return <DispatchForm id={o.id} />;
    case "dispatched": {
      const r = o.roofReceived;
      if (r) {
        const roofer = me.db.orgs.find((x) => x.id === o.rooferId)?.short ?? "The roofer";
        return (
          <div className="space-y-3 text-sm">
            <div className="rounded-xl border-2 p-3" style={{ borderColor: r.allGood ? "var(--color-brand)" : "#f87171" }}>
              <p className="font-bold">📦 Received on site by {r.name} ({roofer}) at {hhmm(r.at)}</p>
              <p className={r.allGood ? "text-good" : "font-semibold text-bad"}>{r.allGood ? "They say everything's there." : `Problem: ${r.note}`}</p>
              {r.sig && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/signoff/roof/${o.id}/sig`} alt={`Signature of ${r.name}`} className="mt-2 h-16 w-40 rounded-lg object-contain ring-1 ring-edge" style={{ background: "#fff" }} />
              )}
            </div>
            {role === "manager" || role === "yard" ? <ApproveRoofReceipt id={o.id} /> : <p className="text-mute">The yard or manager signs it off as delivered.</p>}
          </div>
        );
      }
      return canManage || role === "driver" ? <DeliverForm id={o.id} facts={facts} items={items} /> : <p className="text-sm text-mute">On the van.</p>;
    }
    default:
      return <p className="text-sm text-mute">{o.status === "cancelled" ? "Cancelled." : o.receipt ? (o.receipt.allGood ? "Roofer checked it in: all correct." : "Roofer reported a problem.") : "Waiting for the roofer to check it in on site."}</p>;
  }
}

export const linkBtn = btnGhost;

/** What the 🧭 Guide says for this order, for this person (null = nothing for them to do). */
function orderGuide(o: Order, side: "roofer" | "supplier", role: string, canManage: boolean, canPick: boolean): string | null {
  if (side === "roofer") {
    if (o.lines.some((l) => l.sub?.status === "proposed")) return "The supplier offered a swap — approve or decline it in the item list";
    if (o.status === "dispatched" && !o.roofReceived) return "When the van arrives, say who took it and tap “We've received it”";
    if ((o.status === "delivered" || o.status === "collected") && !o.receipt) return "Check everything arrived, then confirm it — or report a problem";
    return null;
  }
  switch (o.status) {
    case "submitted": return canManage ? "Accept this order — the roofer is waiting for an answer" : null;
    case "accepted": return canPick ? "Go to the bays and tap “Start picking”" : null;
    case "picking": return canPick ? "Tick each item as you pick it, then tap “Picked — ready to load”" : null;
    case "ready": return o.fulfilment === "collect" ? (role !== "driver" ? "When the roofer collects, tap “Handed over — get it signed”" : null) : "Load the van, then send it out";
    case "dispatched": return o.roofReceived ? (role === "manager" || role === "yard" ? "The roofer has it — check the details and approve it as delivered" : null) : (canManage || role === "driver" ? "At the site: tap “Delivered — get it signed” and hand your phone to whoever takes it" : null);
    default: return null;
  }
}
