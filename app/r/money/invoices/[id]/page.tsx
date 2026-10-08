import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { invoiceToken } from "@/lib/biz/money";
import { clock, when } from "@/lib/format";
import { Card } from "@/components/ui";
import { InvoiceDoc } from "@/components/biz/money/InvoiceDoc";
import { InvoiceActions } from "@/components/biz/money/InvoiceActions";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, org } = await requireMe("roofer", ["owner", "office"]);
  const inv = db.invoices.find((i) => i.id === id && i.rooferId === org.id);
  if (!inv) notFound();
  const now = clock();
  const link = `/i/${invoiceToken(inv)}`;
  const msgs = db.messages.filter((m) => m.orgId === org.id && m.ref === inv.id).slice(0, 10);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href="/r/money" className="inline-flex min-h-10 items-center text-sm text-brand">← Money</Link>
        <Link href={`/r/jobs/${inv.jobId}`} className="inline-flex min-h-10 items-center text-sm text-brand">Job →</Link>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2"><InvoiceDoc db={db} inv={inv} now={now} payLink={link} /></div>
        <div className="min-w-0 space-y-4 print:hidden">
          <Card title="Actions"><InvoiceActions id={inv.id} paid={!!inv.paidAt} link={link} /></Card>
          <Card title="Chases & messages">
            {inv.chases.length === 0 && msgs.length === 0 ? <p className="text-sm text-mute">Nothing sent yet. Reminders go automatically at 7, 14 and 30 days overdue.</p> : (
              <ul className="space-y-2 text-sm">
                {inv.chases.map((c, k) => <li key={`c${k}`}><b>{c.stage}-day chase</b> · {c.channel} <span className="text-mute">· {when(c.at)}</span></li>)}
                {msgs.map((m) => <li key={m.id} className="text-mute">{m.channel} to {m.toName}: {m.reason} · {when(m.at)}</li>)}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
