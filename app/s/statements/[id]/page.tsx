import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { clock, when } from "@/lib/format";
import { Card } from "@/components/ui";
import { StatementDoc } from "@/components/biz/statements/StatementDoc";
import { StatementActions } from "@/components/biz/statements/StatementActions";

export default async function StatementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, org } = await requireMe("supplier", ["manager"]);
  const st = db.statements.find((s) => s.id === id && s.supplierId === org.id);
  if (!st) notFound();
  const now = clock();
  const msgs = db.messages.filter((m) => m.orgId === org.id && m.ref === st.id).slice(0, 10);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href="/s/statements" className="inline-flex min-h-10 items-center text-sm text-brand">← Statements</Link>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2"><StatementDoc db={db} st={st} now={now} side="supplier" /></div>
        <div className="order-first min-w-0 space-y-4 print:hidden lg:order-none">
          <Card title={st.status === "draft" ? "Check and send" : "Actions"}><StatementActions id={st.id} status={st.status} paid={!!st.paidAt} claimed={!!st.rooferSaysPaid} /></Card>
          {st.status === "sent" && (
            <Card title="Reminders and messages">
              {st.chases.length === 0 && msgs.length === 0 ? <p className="text-sm text-mute">Nothing sent yet. Reminders go automatically at 7, 14 and 30 days overdue.</p> : (
                <ul className="space-y-2 text-sm">
                  {st.chases.map((c, k) => <li key={`c${k}`}><b>{c.stage}-day reminder</b> · {c.channel} <span className="text-mute">· {when(c.at)}</span></li>)}
                  {msgs.map((m) => <li key={m.id} className="text-mute">{m.channel === "sms" ? "Text" : m.channel} to {m.toName}: {m.reason} · {when(m.at)}</li>)}
                </ul>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
