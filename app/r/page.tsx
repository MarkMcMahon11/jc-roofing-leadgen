import Link from "next/link";
import { clock } from "@/lib/format";
import { requireMe } from "@/lib/auth";
import { DAY, OPEN } from "@/lib/engine";
import { orderRow } from "@/lib/views";
import { salesSummary } from "@/lib/sales";
import { gbp, ymd } from "@/lib/format";
import { Card, Stat, btnGhost, btnPrimary } from "@/components/ui";
import { OrderList } from "@/components/OrderList";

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
  const supplier = db.orgs.find((o) => o.kind === "supplier")!;

  const top = (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <h1 className="text-2xl font-bold">{user.role === "crew" ? "Your materials" : "Materials dashboard"}</h1>
      <div className="ml-auto flex gap-2"><Link href="/r/orders/new" className={btnPrimary}>+ Order materials</Link></div>
    </div>
  );

  if (user.role === "crew") {
    return (
      <>
        {top}
        <div className="mb-5 grid grid-cols-2 gap-3">
          <Stat label="Arriving today / tomorrow" value={arriving.length} />
          <Stat label="Needs you" value={action.length} tone={action.length ? "warn" : "good"} />
        </div>
        <Card title="Check in or approve"><OrderList rows={action} base="/r/orders" showRoofer={false} empty="Nothing waiting on you." /></Card>
        <Card title="Coming to site" className="mt-5"><OrderList rows={arriving} base="/r/orders" showRoofer={false} empty="Nothing due today or tomorrow." /></Card>
      </>
    );
  }

  return (
    <>
      {top}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Open orders" value={open.length} href="/r/orders" />
        <Stat label="Needs you" value={action.length} tone={action.length ? "warn" : "good"} sub="approve swaps, check deliveries" />
        <Stat label="Problems open" value={problems.length} tone={problems.length ? "bad" : "good"} />
        <Stat label="Spend, 30 days" value={gbp(month.total)} sub={`${month.orders} orders · ${supplier.short}`} href={user.role === "owner" || user.role === "office" ? "/r/spend" : undefined} />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="Needs you"><OrderList rows={action} base="/r/orders" showRoofer={false} empty="Nothing waiting on you." /></Card>
        <Card title="Arriving today and tomorrow"><OrderList rows={arriving} base="/r/orders" showRoofer={false} empty="Nothing due." /></Card>
        {problems.length > 0 && <Card title="Problems with the supplier"><OrderList rows={problems} base="/r/orders" showRoofer={false} /></Card>}
        <Card title="All open orders" action={<Link href="/r/orders" className={btnGhost}>All orders</Link>}><OrderList rows={open} base="/r/orders" showRoofer={false} empty="No open orders." /></Card>
      </div>
      <p className="mt-6 text-xs text-mute">Today is {today}. Every step is recorded with who did it and when, so nobody has to chase the yard by phone.</p>
    </>
  );
}
