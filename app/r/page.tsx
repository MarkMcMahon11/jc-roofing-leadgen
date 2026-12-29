import { QuickActions } from "@/components/QuickActions";
import Link from "next/link";
import { clock } from "@/lib/format";
import { requireMe } from "@/lib/auth";
import { DAY, OPEN } from "@/lib/engine";
import { orderRow } from "@/lib/views";
import { salesSummary } from "@/lib/sales";
import { gbp, ymd } from "@/lib/format";
import { Card, Stat, btnGhost, btnPrimary } from "@/components/ui";
import { OrderList } from "@/components/OrderList";
import { Alerts, type Alert } from "@/components/biz/Alerts";
import { WeatherMap } from "@/components/biz/map/WeatherMap";
import { Tracker } from "@/components/biz/track/Tracker";
import { weatherMapProps } from "@/lib/biz/weathermap-props";
import { trackedDeliveries } from "@/lib/biz/tracking";
import { ActButton } from "@/components/ActButton";
import { moneyAlerts, moneyTotals } from "@/lib/biz/money";
import { safetyAlerts } from "@/lib/biz/safety";
import { profitAlerts } from "@/lib/biz/profit";
import { weatherAlerts } from "@/lib/biz/weather";
import { runAutomationsNow } from "@/lib/biz/job-actions";
import { canManage, customerOf, jobsOf, seesMoney } from "@/lib/biz/common";
import { sitesRunningLow, withoutPrices } from "@/lib/biz/sitematerials";
import { SitesLowCard } from "@/components/biz/SitesLowCard";
import { MoneyWatchBanner } from "@/components/biz/MoneyWatchBanner";
import { DashHero } from "@/components/DashHero";
import { ROLE_LABEL } from "@/lib/auth-labels";
import { MyShift } from "@/components/biz/time/MyShift";
import { hoursWatch, myShiftProps } from "@/lib/biz/hours";
import { setupSteps } from "@/lib/biz/join";
import { GettingStarted } from "@/components/join/GettingStarted";

export default async function RooferHome() {
  const { db, org, user } = await requireMe("roofer");
  const now = clock();
  const today = ymd(now);
  const mine = db.orders.filter((o) => o.rooferId === org.id);
  const rows = (pred: (o: (typeof mine)[number]) => boolean) => mine.filter(pred).sort((a, b) => a.neededBy.localeCompare(b.neededBy)).map((o) => orderRow(db, o, now));
  const action = rows((o) => o.lines.some((l) => l.sub?.status === "proposed") || ((o.status === "delivered" || o.status === "collected") && !o.receipt) || (o.channel !== "app" && o.status === "submitted"));
  const arriving = rows((o) => OPEN.includes(o.status) && o.neededBy <= ymd(now + DAY));
  const open = rows((o) => OPEN.includes(o.status));
  const problems = rows((o) => !!o.issue?.open);
  const month = salesSummary(db, 30, { rooferId: org.id }, now);
  const mgr = canManage(user.role);
  let weather: Alert[] = [];
  try { weather = await weatherAlerts(db, org.id, now); } catch { /* forecast unavailable: skip */ }
  const OWNER_ONLY = /^\/r\/(team|hire|money|profit|timesheets|customers|outbox)/;
  const MONEY_PAGES = /^\/r\/(money|profit|spend|hire|timesheets|team)/;
  const alerts: Alert[] = [...weather, ...safetyAlerts(db, org.id, now), ...(seesMoney(user.role) ? [...moneyAlerts(db, org.id, now), ...profitAlerts(db, org.id, now)] : [])].filter((a) => (mgr || !OWNER_ONLY.test(a.href)) && (seesMoney(user.role) || !MONEY_PAGES.test(a.href)))
    .concat(canManage(user.role) ? hoursWatch(db, org.id, now).filter((f) => f.level !== "info").map((f) => ({ text: f.text, href: `/r/hours?w=${f.workerId}`, level: f.level })) : []);
  const jobs = jobsOf(db, org.id);
  const onSite = jobs.filter((j) => j.status === "in_progress");
  const weekAhead = jobs.filter((j) => j.status === "booked" && j.startDate && j.startDate <= ymd(now + 7 * DAY));
  const money = seesMoney(user.role) ? moneyTotals(db, org.id, now) : null;
  const lowSites = sitesRunningLow(db, org, now).filter((s) => mgr || (!!user.workerId && !!jobs.find((j) => j.id === s.jobId)?.crewIds.includes(user.workerId))).map((s) => (seesMoney(user.role) ? s : withoutPrices(s)));
  const [wxProps, deliveries] = await Promise.all([weatherMapProps(db, org), trackedDeliveries(db, { rooferId: org.id }, now)]);
  const maps = (
    <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
      <Card title="🌦 Weather at your job sites" action={<Link href="/r/weather" className="inline-flex min-h-10 items-center text-sm font-semibold text-brand">Open →</Link>}>
        <WeatherMap {...wxProps} compact />
      </Card>
      <Card title="🚚 Deliveries coming to your sites" action={<Link href="/r/deliveries" className="inline-flex min-h-10 items-center text-sm font-semibold text-brand">Open →</Link>}>
        <Tracker initial={deliveries} side="roofer" compact />
      </Card>
    </div>
  );
  const whatsNew = db.notifications.filter((n) => n.orgId === org.id && n.href.startsWith("/r/guide") && !n.readBy.includes(user.id)).length;

  const top = (
    <>
    <DashHero now={now} company={org.name} role={ROLE_LABEL[user.role]} chips={[
      { label: `${onSite.length} on site now`, href: "/r/jobs?s=in_progress" },
      { label: `${weekAhead.length} starting this week`, href: "/r/schedule" },
      ...(lowSites.length ? [{ label: `${lowSites.length} site${lowSites.length === 1 ? "" : "s"} running low`, href: "/r/jobs", tone: "warn" as const }] : []),
      { label: `${arriving.length} deliveries today/tomorrow`, href: "/r/deliveries" },
    ]} />
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <div className="ml-auto flex flex-wrap gap-2">{mgr && <ActButton action={runAutomationsNow} className={btnGhost}>Run today&apos;s automations</ActButton>}<Link href="/r/orders/new" className={btnPrimary}>+ Order materials</Link></div>
    </div>
    </>
  );

  if (user.role === "crew") {
    const myJobs = user.workerId ? jobs.filter((j) => j.crewIds.includes(user.workerId!) && (j.status === "booked" || j.status === "in_progress")).sort((a, b) => (a.startDate ?? "").localeCompare(b.startDate ?? "")) : [];
    return (
      <>
        {top}
        {user.workerId && <MyShift compact {...myShiftProps(db, org.id, user.workerId, now)} />}
        <QuickActions kind="roofer" role={user.role} />
        {whatsNew > 0 && <Link href="/r/guide" className="mb-4 flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white">✨ {whatsNew} new features are live — see what they do and how to use them →</Link>}
        <Alerts alerts={alerts} />
        <SitesLowCard sites={lowSites} canApprove={false} showPrices={false} />
        {maps}
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="On site now" value={onSite.length} sub={onSite.slice(0, 2).map((j) => j.ref).join(", ") || "no jobs on site"} href="/r/jobs?s=in_progress" />
          <Stat label="Starting this week" value={weekAhead.length} href="/r/schedule" />
          {money ? <Stat label="Owed to you" value={gbp(money.outstanding)} sub={money.overdueCount ? `${money.overdueCount} overdue` : "nothing overdue"} tone={money.overdueCount ? "bad" : "good"} href="/r/money" /> : <Stat label="Weather" value="Map" sub="rain, wind, hail" href="/r/weather" />}
          {mgr ? <Stat label="Quotes waiting" value={jobs.filter((j) => j.status === "quoted").length} href="/r/jobs?s=quoted" /> : <Stat label="Clock in" value="⏱" href="/r/clock" />}
        </div>
        {onSite.length > 0 && (
          <Card title="On site today" className="mb-5">
            <ul className="-mx-4 divide-y divide-edge">
              {onSite.map((j) => <li key={j.id}><Link href={`/r/jobs/${j.id}`} className="flex min-h-11 flex-wrap items-center gap-2 px-4 py-2 text-sm hover:bg-slate-50"><b>{j.ref}</b>{j.title}<span className="text-mute">· {customerOf(db, j)?.name} · {j.address}</span></Link></li>)}
            </ul>
          </Card>
        )}
        <div className="mb-5 grid grid-cols-2 gap-3">
          <Stat label="Arriving today / tomorrow" value={arriving.length} />
          <Stat label="Orders to check" value={action.length} tone={action.length ? "warn" : "good"} />
        </div>
        <Card title="Check in or approve"><OrderList hidePrices={!seesMoney(user.role)} rows={action} base="/r/orders" showRoofer={false} empty="Nothing waiting on you." /></Card>
        <Card title="Coming to site" className="mt-5"><OrderList hidePrices={!seesMoney(user.role)} rows={arriving} base="/r/orders" showRoofer={false} empty="Nothing due today or tomorrow." /></Card>
        {user.workerId && (
          <Card title={`My jobs (${myJobs.length})`} className="mt-5">
            {myJobs.length ? (
              <ul className="-mx-4 divide-y divide-edge">
                {myJobs.map((j) => <li key={j.id}><Link href={`/r/jobs/${j.id}`} className="flex min-h-11 flex-wrap items-center gap-2 px-4 py-2 text-sm hover:bg-slate-50"><b>{j.ref}</b>{j.title}<span className="text-mute">· {j.address} · {j.startDate ?? "date tbc"}</span></Link></li>)}
              </ul>
            ) : <p className="text-sm text-mute">You&apos;re not on any jobs yet. You&apos;ll get a WhatsApp and a notice here when you are.</p>}
          </Card>
        )}
      </>
    );
  }

  return (
    <>
      {top}
      {org.joinedAt && !org.setupHidden && user.role === "owner" && <GettingStarted steps={setupSteps(db, org)} company={org.short} />}
      <QuickActions kind="roofer" role={user.role} />
        {whatsNew > 0 && <Link href="/r/guide" className="mb-4 flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white">✨ {whatsNew} new features are live — see what they do and how to use them →</Link>}
      {user.role === "owner" && <MoneyWatchBanner db={db} org={org} now={now} />}
      {user.role === "owner" && !org.logo && <Link href="/r/brand" data-guide="Add your company logo — the assistant fits it to your header" data-guide-p="1" className="lift surface mb-5 flex items-center gap-3 p-4"><span aria-hidden className="text-2xl">✨</span><span className="min-w-0 flex-1"><b className="block">Add your company logo</b><span className="text-sm text-mute">Upload it once — the logo assistant cleans it up and fits it to your header and to what homeowners see.</span></span><span className="font-semibold text-brand">Add →</span></Link>}
      <Alerts alerts={alerts} />
      <SitesLowCard sites={lowSites} canApprove={mgr} showPrices={seesMoney(user.role)} />
      {maps}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="On site now" value={onSite.length} sub={onSite.slice(0, 2).map((j) => j.ref).join(", ") || "no jobs on site"} href="/r/jobs?s=in_progress" />
        <Stat label="Starting this week" value={weekAhead.length} href="/r/schedule" />
        {money ? <Stat label="Owed to you" value={gbp(money.outstanding)} sub={money.overdueCount ? `${money.overdueCount} overdue` : "nothing overdue"} tone={money.overdueCount ? "bad" : "good"} href="/r/money" /> : <Stat label="Weather" value="Map" sub="rain, wind, hail" href="/r/weather" />}
        {mgr ? <Stat label="Quotes waiting" value={jobs.filter((j) => j.status === "quoted").length} href="/r/jobs?s=quoted" /> : <Stat label="Clock in" value="⏱" href="/r/clock" />}
      </div>
      {onSite.length > 0 && (
        <Card title="On site today" className="mb-5">
          <ul className="-mx-4 divide-y divide-edge">
            {onSite.map((j) => <li key={j.id}><Link href={`/r/jobs/${j.id}`} className="flex min-h-11 flex-wrap items-center gap-2 px-4 py-2 text-sm hover:bg-slate-50"><b>{j.ref}</b>{j.title}<span className="text-mute">· {customerOf(db, j)?.name} · {j.address}</span></Link></li>)}
          </ul>
        </Card>
      )}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Open orders" value={open.length} href="/r/orders" />
        <Stat label="Orders to check" value={action.length} tone={action.length ? "warn" : "good"} sub="approve swaps, check deliveries" />
        <Stat label="Problems open" value={problems.length} tone={problems.length ? "bad" : "good"} />
        {seesMoney(user.role) ? <Stat label="Spend, 30 days" value={gbp(month.total)} sub={`${month.orders} orders · ${new Set(mine.map((o) => o.supplierId)).size} suppliers`} href="/r/spend" /> : <Stat label="Orders, 30 days" value={month.orders} sub={`${new Set(mine.map((o) => o.supplierId)).size} suppliers`} href="/r/orders" />}
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="Orders to check"><OrderList hidePrices={!seesMoney(user.role)} rows={action} base="/r/orders" showRoofer={false} empty="Nothing waiting on you." /></Card>
        <Card title="Arriving today and tomorrow"><OrderList hidePrices={!seesMoney(user.role)} rows={arriving} base="/r/orders" showRoofer={false} empty="Nothing due." /></Card>
        {problems.length > 0 && <Card title="Problems with the supplier"><OrderList hidePrices={!seesMoney(user.role)} rows={problems} base="/r/orders" showRoofer={false} /></Card>}
        <Card title="All open orders" action={<Link href="/r/orders" className={btnGhost}>All orders</Link>}><OrderList hidePrices={!seesMoney(user.role)} rows={open} base="/r/orders" showRoofer={false} empty="No open orders." /></Card>
      </div>
      <p className="mt-6 text-xs text-mute">Today is {today}. Every step is recorded with who did it and when, so nobody has to chase the yard by phone.</p>
    </>
  );
}
