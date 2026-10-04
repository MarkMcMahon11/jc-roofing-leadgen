import { getDb } from "@/lib/store";
import { OPEN } from "@/lib/engine";
import { salesSummary } from "@/lib/sales";
import { clock, gbp } from "@/lib/format";
import { CompanyList } from "@/components/CompanyList";

export const dynamic = "force-dynamic";

export default async function Roofers() {
  const db = await getDb();
  const now = clock();
  const roofers = db.orgs.filter((o) => o.kind === "roofer");
  return (
    <CompanyList title="Roofing companies" intro="Open a roofing company to see its dashboard: materials ordered for each job, deliveries on the way, approvals, problems and spend." orgs={roofers}
      stats={(o) => {
        const mine = db.orders.filter((x) => x.rooferId === o.id);
        const needs = mine.filter((x) => x.lines.some((l) => l.sub?.status === "proposed") || ((x.status === "delivered" || x.status === "collected") && !x.receipt)).length;
        return [
          { label: "Open orders", value: String(mine.filter((x) => OPEN.includes(x.status)).length) },
          { label: "Spend 30 d", value: gbp(salesSummary(db, 30, { rooferId: o.id }, now).total) },
          { label: "Needs them", value: String(needs), tone: needs ? "warn" : undefined },
        ];
      }} />
  );
}
