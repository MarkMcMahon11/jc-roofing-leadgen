import { requireMe } from "@/lib/auth";
import { salesSummary } from "@/lib/sales";
import { SalesView } from "@/components/SalesView";

export default async function Spend() {
  const { db, org } = await requireMe("roofer", ["owner", "office"]);
  const s = salesSummary(db, 30, { rooferId: org.id });
  return (<><h1 className="mb-4 text-2xl font-bold">Materials spend</h1><SalesView s={{ ...s, byRoofer: [] }} label="Spend" /></>);
}
