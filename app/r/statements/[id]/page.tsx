import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { clock, when } from "@/lib/format";
import { Card } from "@/components/ui";
import { StatementDoc } from "@/components/biz/statements/StatementDoc";
import { SayPaid } from "@/components/biz/statements/StatementActions";

export default async function RooferStatement({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, org } = await requireMe("roofer", ["owner"]);
  const st = db.statements.find((s) => s.id === id && s.rooferId === org.id && s.status === "sent");
  if (!st) notFound();
  const now = clock();
  const jobs = [...new Set(st.orders.map((o) => o.jobRef).filter(Boolean))];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href="/r/statements" className="inline-flex min-h-10 items-center text-sm text-brand">← Supplier statements</Link>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2"><StatementDoc db={db} st={st} now={now} side="roofer" /></div>
        <div className="order-first min-w-0 space-y-4 print:hidden lg:order-none">
          <Card title="Pay">
            {st.paidAt ? <p className="text-sm text-good">Paid and confirmed by your supplier.</p>
              : st.rooferSaysPaid ? <p className="text-sm">You told them it was paid on {when(st.rooferSaysPaid.at)} ({st.rooferSaysPaid.method}). They&apos;ll confirm once it&apos;s in their bank.</p>
              : <SayPaid id={st.id} />}
          </Card>
          <Card title="Jobs on this statement">
            <p className="text-sm text-mute">{jobs.length ? jobs.join(", ") : "No job references."}</p>
            <p className="mt-2 text-xs text-mute">These materials already count towards each job&apos;s costs on Profit.</p>
          </Card>
          {st.chases.length > 0 && (
            <Card title="Reminders">
              <ul className="space-y-1 text-sm">{st.chases.map((c, k) => <li key={k}>{c.stage}-day reminder · <span className="text-mute">{when(c.at)}</span></li>)}</ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
