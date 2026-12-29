import Link from "next/link";
import { clock } from "@/lib/format";
import { requireMe } from "@/lib/auth";
import { ACCEPT_ALERT_MIN, DAY, OPEN, stockRows, waitingMinutes } from "@/lib/engine";
import { salesSummary } from "@/lib/sales";
import { gbp, num } from "@/lib/format";
import { Card, Stat, Table, btnGhost } from "@/components/ui";
import { SalesView } from "@/components/SalesView";
import { ActButton } from "@/components/ActButton";
import { resetDemo } from "@/lib/actions";

export default async function Network() {
  const { db } = await requireMe("platform");
  const now = clock();
  const s = salesSummary(db, 30, {}, now);
  const open = db.orders.filter((o) => OPEN.includes(o.status));
  const late = db.orders.filter((o) => waitingMinutes(o, now) >= ACCEPT_ALERT_MIN).length;
  const issues = db.orders.filter((o) => o.issue?.open).length;
  const today = db.orders.filter((o) => Date.parse(o.createdAt) > now - DAY).length;
  const viaApp = db.orders.filter((o) => Date.parse(o.createdAt) > now - 30 * DAY);
  const digital = viaApp.length ? Math.round((viaApp.filter((o) => o.channel === "app").length / viaApp.length) * 100) : 0;
  const orgs = db.orgs.filter((o) => o.kind !== "platform");
  const asking = db.joinRequests.filter((r) => r.status === "new");
  return (
    <>
      {asking.length > 0 && (
        <Link href="/admin/join" className="surface mb-4 flex flex-wrap items-center gap-3 border-l-4 p-4" style={{ borderLeftColor: "var(--color-brand)" }}>
          <span className="min-w-0 flex-1"><b className="block">{asking.length === 1 ? `${asking[0].company} is asking to join the network` : `${asking.length} roofing companies are asking to join the network`}</b><span className="text-sm text-mute">Check {asking.length === 1 ? "it" : "them"} and approve or decline.</span></span>
          <span className="font-semibold text-brand">Check {asking.length === 1 ? "it" : "them"} →</span>
        </Link>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Network overview</h1>
        <div className="ml-auto"><ActButton action={resetDemo} className={btnGhost} confirm="Throw away all demo changes and start fresh?">Reset demo data</ActButton></div>
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Companies" value={orgs.length} sub={`${orgs.filter((o) => o.kind === "roofer").length} roofers · ${orgs.filter((o) => o.kind === "supplier").length} suppliers`} />
        <Stat label="Orders, 24 h" value={today} />
        <Stat label="Open orders" value={open.length} href="/admin/orders" />
        <Stat label="Unaccepted 30+ min" value={late} tone={late ? "bad" : "good"} />
        <Stat label="Open problems" value={issues} tone={issues ? "bad" : "good"} />
        <Stat label="Placed in-app" value={`${digital}%`} sub="vs phone / counter, 30 days" tone={digital >= 70 ? "good" : "warn"} />
      </div>
      <Card title="Companies on the network" className="mb-5">
        <Table head={["Company", "Type", "Orders (30 d)", "Value (30 d)", "Open", "Health"]}>
          {orgs.map((o) => {
            const theirs = db.orders.filter((x) => (x.rooferId === o.id || x.supplierId === o.id) && Date.parse(x.createdAt) > now - 30 * DAY);
            const val = o.kind === "supplier" ? salesSummary(db, 30, { supplierId: o.id }, now).total : salesSummary(db, 30, { rooferId: o.id }, now).total;
            const low = o.kind === "supplier" ? stockRows(db, o.id, now).filter((r) => r.status !== "ok").length : 0;
            const probs = db.orders.filter((x) => (x.rooferId === o.id || x.supplierId === o.id) && x.issue?.open).length;
            return (
              <tr key={o.id}>
                <td className="px-4 py-2.5 font-medium"><span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: o.color }} />{o.name}<div className="text-xs text-mute">{o.town}</div></td>
                <td className="px-4 py-2.5 capitalize">{o.kind}</td>
                <td className="px-4 py-2.5 tabular">{num(theirs.length)}</td>
                <td className="px-4 py-2.5 tabular">{gbp(val)}</td>
                <td className="px-4 py-2.5 tabular">{db.orders.filter((x) => (x.rooferId === o.id || x.supplierId === o.id) && OPEN.includes(x.status)).length}</td>
                <td className="px-4 py-2.5 text-sm">{[low ? `${low} items low` : "", probs ? `${probs} problems` : ""].filter(Boolean).join(" · ") || "OK"}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
      <SalesView s={s} label="Network sales" />
      <p className="mt-4 text-sm"><Link href="/admin/activity" className="font-semibold text-brand">See every action across the network →</Link></p>
    </>
  );
}
