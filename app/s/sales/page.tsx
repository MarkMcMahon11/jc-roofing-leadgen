import { requireMe } from "@/lib/auth";
import { salesSummary } from "@/lib/sales";
import { SalesView } from "@/components/SalesView";

export default async function Sales() {
  const { db, org } = await requireMe("supplier", ["manager"]);
  return (<><h1 className="mb-4 text-2xl font-bold">Sales</h1><SalesView s={salesSummary(db, 30, { supplierId: org.id })} /></>);
}
