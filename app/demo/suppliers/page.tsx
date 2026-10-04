import { getDb } from "@/lib/store";
import { OPEN, stockRows } from "@/lib/engine";
import { salesSummary } from "@/lib/sales";
import { clock, gbp } from "@/lib/format";
import { CompanyList } from "@/components/CompanyList";

export const dynamic = "force-dynamic";

export default async function Suppliers() {
  const db = await getDb();
  const now = clock();
  return (
    <CompanyList title="Suppliers" intro="Open a supplier to see its dashboard: orders coming in, picking, deliveries, yard stock, reorders and sales." orgs={db.orgs.filter((o) => o.kind === "supplier")}
      stats={(o) => {
        const low = stockRows(db, o.id, now).filter((r) => r.status !== "ok").length;
        return [
          { label: "Open orders", value: String(db.orders.filter((x) => x.supplierId === o.id && OPEN.includes(x.status)).length) },
          { label: "Sales 30 d", value: gbp(salesSummary(db, 30, { supplierId: o.id }, now).total) },
          { label: "Low stock", value: String(low), tone: low ? "warn" : undefined },
        ];
      }} />
  );
}
