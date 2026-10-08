import { requireMe } from "@/lib/auth";
import { when } from "@/lib/format";
import { Badge, Card, Empty } from "@/components/ui";

export default async function Outbox() {
  const { db, org } = await requireMe("roofer", ["owner", "office"]);
  const msgs = db.messages.filter((m) => m.orgId === org.id).slice(0, 200);
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Messages sent automatically</h1>
      <p className="mb-4 max-w-3xl text-sm text-mute">Every text, email and WhatsApp the system writes for you: payment chases, weather moves, review requests, reminders, storm alerts. They show as <b>queued</b> until a text/email provider is connected, then they go out for real.</p>
      <Card>
        {msgs.length ? (
          <ul className="-mx-4 divide-y divide-edge">
            {msgs.map((m) => (
              <li key={m.id} className="px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2"><b>{m.toName}</b><span className="text-mute">{m.to}</span><Badge>{m.channel}</Badge><Badge tone={m.status === "sent" ? "green" : m.status === "failed" ? "red" : "amber"}>{m.status}</Badge><span className="ml-auto text-xs text-mute">{when(m.at)}</span></div>
                <div className="text-xs font-medium text-mute">{m.reason}</div>
                {m.subject && <div className="font-medium">{m.subject}</div>}
                <p className="whitespace-pre-line">{m.body}</p>
              </li>
            ))}
          </ul>
        ) : <Empty>Nothing yet. Automations put their messages here.</Empty>}
      </Card>
    </>
  );
}
