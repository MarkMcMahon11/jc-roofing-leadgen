import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { OrderDetail } from "@/components/OrderDetail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireMe("supplier");
  const o = me.db.orders.find((x) => x.id === id && x.supplierId === me.org.id);
  if (!o) notFound();
  return <OrderDetail me={me} order={o} />;
}
