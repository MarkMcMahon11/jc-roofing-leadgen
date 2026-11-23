import { QuickActions } from "@/components/QuickActions";
import { seesMoney } from "@/lib/biz/common";
import Link from "next/link";
import { clock } from "@/lib/format";
import { requireMe } from "@/lib/auth";
import { ACCEPT_ALERT_MIN, DAY, RESERVING, stockRows, waitingMinutes, orderValue } from "@/lib/engine";
import { againLine, elsewhere, orderRow } from "@/lib/views";
import { OrderAgainButton } from "@/components/OrderAgainButton";
import { milesLabel } from "@/lib/geo";
import { gbp, num, ymd } from "@/lib/format";
import { Badge, Card, Empty, Stat, btnGhost, btnPrimary } from "@/components/ui";
import { OrderList } from "@/components/OrderList";
import { ActButton } from "@/components/ActButton";
import { moveOrder } from "@/lib/actions";
import { supplierAlerts } from "@/lib/biz/supplier-alerts";
import { Alerts } from "@/components/biz/Alerts";
import { ComingInCard } from "@/components/biz/track/ComingInCard";
import { customerSitesLow } from "@/lib/biz/sitematerials";
import { CustomerSitesCard } from "@/components/biz/CustomerSitesCard";
import { DashHero } from "@/components/DashHero";
import { MoneyWatchBanner } from "@/components/biz/MoneyWatchBanner";
import { TeamTodayCard } from "@/components/biz/TeamTodayCard";
import { ROLE_LABEL } from "@/lib/auth-labels";
import { AlertTriangle, ClipboardList, Inbox, PackageX, PoundSterling, Truck } from "lucide-react";

export default async function SupplierHome() {
  const me = await requireMe("supplier");
  const { db, org, user } = me;
  const now = clock();
  const today = ymd(now);
  const tomorrow = ymd(now + DAY);
  const mine = db.orders.filter((o) => o.supplierId === org.id);
  const rows = (pred: (o: (typeof mine)[number]) => boolean) =>
    mine.filter(pred).sort((a, b) => a.neededBy.localeCompare(b.neededBy) || a.createdAt.localeCompare(b.createdAt)).map((o) => orderRow(db, o, now));

  const fresh = rows((o) => o.status === "submitted");
  const late = mine.filter((o) => waitingMinutes(o, now) >= ACCEPT_ALERT_MIN).length;
  const dueToday = mine.filter((o) => RESERVING.includes(o.status) && o.neededBy <= today);
  const toPick = rows((o) => o.status === "accepted" || o.status === "picking");
  const loads = rows((o) => o.status === "ready" && o.fulfilment === "delivery" && o.neededBy <= tomorrow);
  const outNow = rows((o) => o.status === "dispatched");
  const toSignOff = rows((o) => o.status === "dispatched" && !!o.roofReceived); // roofer's crew said they've got it
  const collections = rows((o) => o.status === "ready" && o.fulfilment === "collect");
  const problems = rows((o) => !!o.issue?.open || o.lines.some((l) => l.sub?.status === "declined"));
  const stock = stockRows(db, org.id, now);
  const customerSites = customerSitesLow(db, org.id, now, new Map(stock.map((r) => [r.product.sku, r.available])));
  const low = stock.filter((s) => s.status !== "ok").sort((a, b) => (a.coverDays ?? 999) - (b.coverDays ?? 999));
  const weekSales = mine
    .filter((o) => (o.status === "delivered" || o.status === "collected" || o.status === "dispatched") && Date.parse(o.updatedAt) > now - 7 * DAY)
    .reduce((s, o) => s + orderValue(o, db.products), 0);

  const lorries = db.purchaseOrders.filter((p) => p.supplierId === org.id && p.status === "sent" && (p.stage === "on_the_way" || p.expectedAt === today)).length;
  const greeting = (
    <DashHero now={now} company={org.name} role={ROLE_LABEL[user.role]} chips={[
      { label: `${fresh.length} new order${fresh.length === 1 ? "" : "s"}${late ? ` · ${late} waiting` : ""}`, href: "/s/orders", tone: late ? "bad" : undefined },
      { label: `${dueToday.length} due today`, href: "/s/orders", tone: dueToday.length ? "warn" : undefined },
      { label: `${outNow.length} out on the vans`, href: "/s/deliveries" },
      ...(lorries ? [{ label: `${lorries} lorr${lorries === 1 ? "y" : "ies"} arriving`, href: "/s/deliveries#in" }] : []),
      ...(user.role === "manager" ? [{ label: `${gbp(weekSales)} sold this week`, href: "/s/sales" }] : []),
    ]} />
  );
  const alerts = supplierAlerts(db, org.id, now).filter((a) => !a.roles || a.roles.includes(user.role));
  const hello = <>{greeting}<Alerts alerts={alerts} /></>;

  if (user.role === "yard") {
    return (
      <>
        {hello}
        <QuickActions kind="supplier" role={user.role} />
        {toSignOff.length > 0 && <Card title={`📦 Received on site — sign off as delivered (${toSignOff.length})`} className="mb-5"><OrderList hidePrices={!seesMoney(user.role)} rows={toSignOff} base="/s/orders" empty="" /></Card>}
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat label="To pick" value={toPick.length} tone={toPick.length ? "warn" : "good"} />
          <Stat label="Due today" value={dueToday.length} tone={dueToday.length ? "warn" : undefined} />
          <Stat label="Collections waiting" value={collections.length} />
        </div>
        <Card title="Your picks (most urgent first)"><OrderList hidePrices={!seesMoney(user.role)} rows={toPick.filter((r) => r.pickerId === user.id)} base="/s/orders" empty="Nothing assigned to you — take one from below." /></Card>
        <Card title="Not assigned yet — anyone can pick" className="mt-5"><OrderList hidePrices={!seesMoney(user.role)} rows={toPick.filter((r) => !r.pickerId)} base="/s/orders" empty="Everything has a picker." /></Card>
        <ComingInCard db={db} org={org} className="mt-5" />
        <div className="mt-5"><CustomerSitesCard sites={customerSites} canNudge={false} /></div>
        <Card title="Ready for collection" className="mt-5"><OrderList hidePrices={!seesMoney(user.role)} rows={collections} base="/s/orders" empty="No collections waiting." /></Card>
      </>
    );
  }

  if (user.role === "driver") {
    const run = loads.concat(outNow).filter((r) => !r.driverId || r.driverId === user.id); // yours, plus any nobody's taken
    return (
      <>
        {hello}
        <QuickActions kind="supplier" role={user.role} />
        <div className="mb-5 grid grid-cols-2 gap-3">
          <Stat label="To load" value={loads.length} tone={loads.length ? "warn" : undefined} />
          <Stat label="On the van" value={outNow.length} />
        </div>
        <Card title="Today's run" action={<Link href="/s/deliveries" className="inline-flex min-h-10 items-center text-sm font-semibold text-brand">All deliveries →</Link>}>
          {run.length ? (
            <ul className="-mx-4 divide-y divide-edge">
              {run.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Link href={`/s/orders/${r.id}`} className="min-w-0 flex-1">
                    <div className="font-semibold">{r.id} · <span style={{ color: r.rooferColor }}>{r.roofer}</span></div>
                    <div className="text-sm text-mute">{r.site}{!r.driverId ? " · not assigned — yours if you load it" : ""}</div>
                  </Link>
                  {r.status === "ready" ? (
                    <ActButton action={moveOrder.bind(null, r.id, "dispatched", { van: "Van 1" })}>Loaded — leaving</ActButton>
                  ) : (
                    <Link href={`/s/orders/${r.id}`} className={btnPrimary}>Mark delivered →</Link>
                  )}
                </li>
              ))}
            </ul>
          ) : <Empty>No deliveries to do.</Empty>}
        </Card>
      </>
    );
  }

  if (user.role === "counter") {
    return (
      <>
        {hello}
        <QuickActions kind="supplier" role={user.role} />
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="New — accept" value={fresh.length} tone={late ? "bad" : fresh.length ? "warn" : "good"} sub={late ? `${late} waiting over ${ACCEPT_ALERT_MIN} min` : undefined} />
          <Stat label="Due today" value={dueToday.length} />
          <Stat label="Collections" value={collections.length} />
          <Stat label="Problems" value={problems.length} tone={problems.length ? "bad" : "good"} />
        </div>
        <div className="mb-5 flex flex-wrap gap-2">
          <Link href="/s/orders/new" className={btnPrimary}>+ Log a phone / counter order</Link>
          <Link href="/s/stock" className={btnGhost}>Check stock</Link>
        </div>
        <CustomerSitesCard sites={customerSites} canNudge />
        <Card title="New orders — accept so the roofer knows it's seen">
          {fresh.length ? (
            <ul className="-mx-4 divide-y divide-edge">
              {fresh.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Link href={`/s/orders/${r.id}`} className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 font-semibold">{r.id} <span style={{ color: r.rooferColor }}>{r.roofer}</span>{r.flags.map((f) => <Badge key={f} tone="red">{f}</Badge>)}</div>
                    <div className="text-sm text-mute">{r.jobRef} · {r.lines} items{seesMoney(user.role) ? ` · ${gbp(r.value)}` : ""} · needed {r.neededBy}</div>
                  </Link>
                  <ActButton action={moveOrder.bind(null, r.id, "accepted", {})}>Accept</ActButton>
                </li>
              ))}
            </ul>
          ) : <Empty>No new orders waiting.</Empty>}
        </Card>
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <Card title="Ready for collection"><OrderList hidePrices={!seesMoney(user.role)} rows={collections} base="/s/orders" empty="None waiting." /></Card>
          <Card title="Problems & declined swaps"><OrderList hidePrices={!seesMoney(user.role)} rows={problems} base="/s/orders" empty="No problems open." /></Card>
        </div>
      </>
    );
  }

  // manager
  const outItems = stock.filter((s) => s.status === "out");
  return (
    <>
      {hello}
        <QuickActions kind="supplier" role={user.role} />
        {user.role === "manager" && <MoneyWatchBanner db={db} org={org} now={now} />}
        {user.role === "manager" && !org.logo && <Link href="/s/brand" data-guide="Add your company logo — the assistant fits it to your header" data-guide-p="1" className="lift surface mb-5 flex items-center gap-3 p-4"><span aria-hidden className="text-2xl">✨</span><span className="min-w-0 flex-1"><b className="block">Add your company logo</b><span className="text-sm text-mute">Upload it once — the logo assistant cleans it up and fits it to your header.</span></span><span className="font-semibold text-brand">Add →</span></Link>}
        {toSignOff.length > 0 && <Card title={`📦 Received on site — sign off as delivered (${toSignOff.length})`} className="mb-5"><OrderList hidePrices={!seesMoney(user.role)} rows={toSignOff} base="/s/orders" empty="" /></Card>}
        <TeamTodayCard db={db} supplierId={org.id} className="mb-5" canEdit={user.role === "manager"} />
      {outItems.length > 0 && (
        <div className="surface rise mb-5 border-red-300/60 p-4" style={{ boxShadow: "0 0 0 1px color-mix(in srgb, var(--color-bad) 25%, transparent), 0 18px 40px -24px color-mix(in srgb, var(--color-bad) 55%, transparent)" }}>
          <div className="flex flex-wrap items-start gap-2">
            <div className="flex flex-1 items-center gap-2 font-semibold text-bad"><span className="grid size-8 place-items-center rounded-lg bg-bad-tint"><PackageX size={16} aria-hidden /></span>Out of stock: {outItems.length} item{outItems.length === 1 ? "" : "s"}</div>
            {outItems.some((s) => !s.onOrder && !s.drafted) && <OrderAgainButton lines={outItems.filter((s) => !s.onOrder && !s.drafted).map(againLine)} manager label={`Order all ${outItems.filter((s) => !s.onOrder && !s.drafted).length} not on order`} />}
          </div>
          <ul className="mt-1 space-y-1 text-sm">
            {outItems.map((s) => { const a = elsewhere(db, org, s.product.sku)[0]; return (
              <li key={s.product.sku}><Link href={`/s/stock/${s.product.sku}`} className="font-medium underline">{s.product.name}</Link>{s.reserved > 0 ? ` — ${num(s.reserved)} promised to roofers` : ""}{s.onOrder ? ` · ${num(s.onOrder)} on the way` : s.drafted ? " · purchase order waiting for approval" : ""}{a ? <span className="text-good"> · in stock at {a.short} ({milesLabel(a.miles)}, {a.left} left) if you need it sooner</span> : ""}</li>
            ); })}
          </ul>
        </div>
      )}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat i={0} icon={<Inbox size={14} />} label="New orders" value={fresh.length} tone={late ? "bad" : undefined} sub={late ? `${late} not accepted ${ACCEPT_ALERT_MIN}+ min` : "all seen"} href="/s/orders" />
        <Stat i={1} icon={<ClipboardList size={14} />} label="Due today" value={dueToday.length} tone={dueToday.length ? "warn" : undefined} sub="not yet out of the yard" href="/s/orders" />
        <Stat i={2} icon={<Truck size={14} />} label="Out for delivery" value={outNow.length} href="/s/deliveries" />
        <Stat i={3} icon={<PackageX size={14} />} label="Low / out of stock" value={low.length} tone={low.length ? "warn" : "good"} href="/s/reorder" />
        <Stat i={4} icon={<AlertTriangle size={14} />} label="Problems" value={problems.length} tone={problems.length ? "bad" : "good"} />
        <Stat i={5} icon={<PoundSterling size={14} />} label="Sales, 7 days" value={gbp(weekSales)} href="/s/sales" />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Orders to check">
            <OrderList hidePrices={!seesMoney(user.role)} rows={rows((o) => orderRow(db, o, now).flags.length > 0 && o.status !== "cancelled" && !(o.status === "delivered" && o.receipt?.allGood))} base="/s/orders" empty="Nothing needs you right now." />
          </Card>
          <Card title="Due today and tomorrow" action={<Link href="/s/orders" className="inline-flex min-h-10 items-center text-sm font-semibold text-brand">Order board →</Link>}>
            <OrderList hidePrices={!seesMoney(user.role)} rows={rows((o) => RESERVING.includes(o.status) && o.neededBy <= tomorrow)} base="/s/orders" empty="Nothing due." />
          </Card>
          <ComingInCard db={db} org={org} />
          <CustomerSitesCard sites={customerSites} canNudge />
        </div>
        <Card title="Buy before it runs out" action={<Link href="/s/reorder" className="inline-flex min-h-10 items-center text-sm font-semibold text-brand">Reorder →</Link>}>
          {low.length ? (
            <ul className="-mx-4 divide-y divide-edge text-sm">
              {low.slice(0, 8).map((s) => (
                <li key={s.product.sku} className="px-4 py-2.5">
                  <Link href={`/s/stock/${s.product.sku}`} className="flex items-start justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block font-medium">{s.product.name}</span>
                      <span className="block text-mute">{num(s.available)} available{s.coverDays !== null ? ` · ~${Math.max(0, Math.floor(s.coverDays))} days left` : ""}</span>
                      {s.status === "out" && (() => { const a = elsewhere(db, org, s.product.sku)[0]; return a ? <span className="block text-xs font-medium text-good">In stock at {a.short} ({milesLabel(a.miles)})</span> : null; })()}
                    </span>
                    <Badge tone={s.status === "out" ? "red" : "amber"}>{s.status === "out" ? "Out" : "Low"}</Badge>
                  </Link>
                  <div className="mt-1.5"><OrderAgainButton lines={[againLine(s)]} manager onOrder={s.onOrder + s.drafted} compact /></div>
                </li>
              ))}
            </ul>
          ) : <Empty>Everything is above its reorder point.</Empty>}
        </Card>
      </div>
    </>
  );
}
