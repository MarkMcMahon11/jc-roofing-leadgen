import { requireMe } from "@/lib/auth";
import { when } from "@/lib/format";
import { Badge, Card, Empty } from "@/components/ui";
import { sendingState } from "@/lib/deliver";

export default async function Outbox() {
  const { db, org } = await requireMe("roofer", ["owner"]);
  const msgs = db.messages.filter((m) => m.orgId === org.id).slice(0, 200);
  const st = sendingState();
  const live = st.sms || st.email;
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Messages sent automatically</h1>
      <p className="mb-3 max-w-3xl text-sm text-mute">Every text, email and WhatsApp the system writes for you: quote-page prices and bookings, payment chases, weather moves, review requests, reminders, storm alerts.</p>
      <p className={`mb-4 max-w-3xl rounded-xl px-3.5 py-2.5 text-sm ${live ? "bg-good-tint text-good" : "bg-warn-tint text-warn"}`}>
        {live ? <><b>Sending is on</b>: {[st.sms && "texts (WhatsApp messages go as texts for now)", st.email && "emails"].filter(Boolean).join(" and ")} go out for real within a minute.{!st.sms ? " Texts stay queued until a text provider is connected." : !st.email ? " Emails stay queued until an email provider is connected." : ""}</>
          : <><b>Nothing is sent yet</b> because {st.why}. Messages show as <b>queued</b> so you can see exactly what would go out.</>}
      </p>
      <Card>
        {msgs.length ? (
          <ul className="-mx-4 divide-y divide-edge">
            {msgs.map((m) => (
              <li key={m.id} className="px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2"><b>{m.toName}</b><span className="text-mute">{m.to}</span><Badge>{m.channel}</Badge><Badge tone={m.status === "sent" ? "green" : m.status === "failed" ? "red" : "amber"}>{m.status}{m.via ? " as a text" : ""}</Badge><span className="ml-auto text-xs text-mute">{when(m.at)}</span></div>
                <div className="text-xs font-medium text-mute">{m.reason}{m.sentAt ? ` · sent ${when(m.sentAt)}` : ""}</div>
                {m.status === "failed" && m.error && <div className="text-xs font-semibold text-bad">Not sent: {m.error}</div>}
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
