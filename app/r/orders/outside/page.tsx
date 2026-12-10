import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { customerOf, jobsOf } from "@/lib/biz/common";
import { channelsFor } from "@/lib/biz/outside";
import { clock, ymd } from "@/lib/format";
import { Card } from "@/components/ui";
import { OutsideOrderForm } from "@/components/biz/outside/OutsideOrderForm";

export const metadata = { title: "Order from another supplier" };

export default async function OutsideOrderPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const { db, org } = await requireMe("roofer", ["owner", "office"]);
  const sp = await searchParams;
  const suppliers = db.outsideSuppliers.filter((s) => s.rooferId === org.id && s.active).sort((a, b) => a.name.localeCompare(b.name)).map((s) => {
    const ch = channelsFor(s);
    return { id: s.id, name: s.name, how: [ch.sms && `by text to ${s.phone}`, ch.email && `by email to ${s.email}`].filter(Boolean).join(" and ") };
  });
  const jobs = jobsOf(db, org.id).filter((j) => j.status === "booked" || j.status === "in_progress" || j.status === "quoted").map((j) => {
    const c = customerOf(db, j);
    const lead = db.workers.find((w) => w.id === j.crewIds[0]);
    const surname = (c?.name ?? j.title).trim().split(/\s+/).pop() ?? j.title;
    return { id: j.id, label: `${j.ref} · ${j.title} · ${j.town}`, siteName: `${surname} — ${j.title}`, address: j.address.toLowerCase().includes(j.town.toLowerCase()) ? j.address : `${j.address}, ${j.town}`, contactName: lead?.name, contactPhone: lead?.phone };
  });
  return (
    <div className="space-y-4">
      <Link href="/r/orders" className="inline-flex min-h-10 items-center text-sm text-brand">← Orders</Link>
      <div>
        <h1 className="text-2xl font-bold">Order from another supplier</h1>
        <p className="text-mute">For merchants who aren&apos;t on the network yet. They get the order as a private link by text or email and confirm the delivery date with one tap — you&apos;ll be told straight away. For network suppliers, use <Link href="/r/orders/new" className="text-brand">New order</Link>: stock is checked live and you can track the lorry.</p>
      </div>
      <Card><OutsideOrderForm suppliers={suppliers} jobs={jobs} today={ymd(clock())} initialJob={sp.job} /></Card>
    </div>
  );
}
