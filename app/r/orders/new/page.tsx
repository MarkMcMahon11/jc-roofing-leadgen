import { seesMoney } from "@/lib/biz/common";
import { requireMe } from "@/lib/auth";
import { catalogFor, offersFor } from "@/lib/views";
import { clock } from "@/lib/format";
import { OrderBuilder } from "@/components/OrderBuilder";

export default async function NewOrder({ searchParams }: { searchParams: Promise<{ supplier?: string; sku?: string; qty?: string; job?: string; again?: string }> }) {
  const { db, org, user } = await requireMe("roofer");
  const cash = seesMoney(user.role); // trade prices are the owner's only — stripped before they reach anyone else's phone
  const sp = await searchParams;
  const suppliers = db.orgs.filter((o) => o.kind === "supplier");
  const catalogs = Object.fromEntries(suppliers.map((s) => [s.id, catalogFor(db, s.id).map((c) => (cash ? c : { ...c, price: 0 }))]));
  // Open on: the supplier asked for (from Find materials), else the first trusted supplier, else their usual one.
  const firstTrusted = org.trusted?.find((id) => catalogs[id]);
  // "Order again": the same supplier, items and quantities as a past order (items they no longer sell are dropped)
  const again = typeof sp.again === "string" ? db.orders.find((o) => o.id === sp.again && o.rooferId === org.id) : undefined;
  const initialSupplier = again && catalogs[again.supplierId] ? again.supplierId : suppliers.some((s) => s.id === sp.supplier) ? sp.supplier! : firstTrusted ?? (org.preferred && catalogs[org.preferred] ? org.preferred : suppliers[0].id);
  const offers = Object.fromEntries([...offersFor(db, org, clock())].map(([k, list]) => [k, cash ? list : list.map((x) => ({ ...x, price: 0 }))]));
  const qty = Math.min(100000, Math.max(1, Math.floor(Number(sp.qty) || 1)));
  const initialCart = again && catalogs[again.supplierId]
    ? again.lines.filter((l) => catalogs[initialSupplier].some((c) => c.sku === l.sku)).reduce<Record<string, number>>((m, l) => ({ ...m, [l.sku]: (m[l.sku] ?? 0) + l.qty }), {})
    : sp.sku && catalogs[initialSupplier].some((c) => c.sku === sp.sku) ? { [sp.sku]: qty } : undefined;
  const lastOrder: Record<string, { sku: string; qty: number }[]> = {};
  for (const s of suppliers) {
    const last = db.orders.filter((o) => o.rooferId === org.id && o.supplierId === s.id && o.status !== "cancelled").sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (last) lastOrder[s.id] = last.lines.map((l) => ({ sku: l.sku, qty: l.qty }));
  }
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">New order</h1>
      {(() => {
        const j = typeof sp.job === "string" ? db.jobs.find((x) => x.id === sp.job && x.rooferId === org.id) : undefined;
        if (again) return <p className="mb-3 rounded-lg bg-brand-tint px-3 py-2 text-sm text-brand">🔁 Ordering again from <b>{again.id}</b> ({again.jobRef}) — same items and quantities. Change anything, pick the job and send.</p>;
        return j ? <p className="mb-3 rounded-lg bg-brand-tint px-3 py-2 text-sm text-brand">🚚 Delivering to <b>{j.ref} {j.title}</b> · {j.address}. Pick the materials below and send.</p> : null;
      })()}
      <p className="mb-4 text-sm text-mute">Goes straight into the supplier&apos;s system. You&apos;ll see when it&apos;s accepted, picked, on the van and delivered — or ready to collect.</p>
      <OrderBuilder jobs={db.jobs.filter((j) => j.rooferId === org.id && ["quoted", "booked", "in_progress"].includes(j.status)).map((j) => ({ id: j.id, label: `${j.ref} ${j.title}`, address: j.address, start: j.startDate }))} initialJob={typeof sp.job === "string" ? sp.job : undefined} catalogs={catalogs} offers={offers} suppliers={suppliers.map((s) => ({ id: s.id, name: `${org.trusted?.includes(s.id) ? "★ " : ""}${s.name}` }))} initialSupplier={initialSupplier} initialCart={initialCart}
        mode="roofer" base="/r/orders" lastOrder={lastOrder} hidePrices={!cash} />
    </>
  );
}
