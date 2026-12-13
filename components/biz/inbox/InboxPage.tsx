// Company inbox (supplier and roofer): conversations on the left, the open one on the right; on phones one at a time.
import Link from "next/link";
import type { Me } from "@/lib/auth";
import { canUseInbox, contactsFor, convoWith, mine, orgParty, other, parseParty, partyKey, partyName, unreadIn } from "@/lib/biz/inbox";
import { Thread, type ThreadMsg } from "./Thread";
import type { Db, Party } from "@/lib/types";

const short = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const kindOf = (db: Db, p: Party) => (p.kind === "home" ? "Customer" : p.kind === "applicant" ? "Looking for work · network feed" : db.orgs.find((o) => o.id === p.id)?.kind === "supplier" ? "Supplier" : "Roofing company");

export function InboxPage({ me, params }: { me: Me; params: { c?: string; to?: string } }) {
  const { db, org, user } = me;
  const base = org.kind === "supplier" ? "/s" : "/r";
  if (!canUseInbox(user.role)) {
    return <section className="surface mx-auto max-w-xl p-6 text-center"><h1 className="text-xl font-bold">Messages</h1><p className="mt-2 text-mute">Messages with other companies and customers are handled by the office. Ask them to pass a message on.</p></section>;
  }
  const meP = orgParty(org.id);
  const convos = mine(db, meP);
  const contacts = contactsFor(db, org);
  const fresh = contacts.filter((p) => !convoWith(db, meP, p));
  // Which conversation is open: ?c=<id>, or ?to=<party> (existing or a new one), else the newest on wide screens
  const toParty = params.to ? parseParty(params.to) : null;
  const target = toParty && contacts.some((p) => partyKey(p) === partyKey(toParty)) ? toParty : null;
  const open = (params.c && convos.find((c) => c.id === params.c)) || (target ? convoWith(db, meP, target) : undefined);
  const withWho = open ? other(open, meP) : target;
  const chosen = !!(params.c || params.to);
  const shown = open ?? (withWho ? undefined : convos[0]);
  const shownWho = shown ? other(shown, meP) : withWho;

  // Shared inbox: my own messages say "You", a colleague's say their name, the other side's say name · company
  const fromUs = (m: { from: Party }) => m.from.kind === "org" && m.from.id === org.id;
  const label = (m: { from: Party; by: string; name: string }) => fromUs(m) ? (m.by === user.id ? "You" : m.name)
    : m.from.kind === "org" ? (m.name.includes(db.orgs.find((o) => o.id === m.from.id)?.short ?? "\u0000") ? m.name : `${m.name} · ${partyName(db, m.from)}`) : m.name;
  const msgs: ThreadMsg[] = (shown?.messages ?? []).map((m) => ({ id: m.id, at: m.at, mine: fromUs(m), name: label(m), text: m.text }));
  const row = (href: string, title: string, sub: string, badge: number, on: boolean, when?: string) => (
    <li key={href}>
      <Link href={href} aria-current={on ? "page" : undefined} className={`flex min-h-14 items-center gap-3 rounded-xl px-3 py-2 ${on ? "bg-brand-tint" : "hover:bg-brand-tint/60"}`}>
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-[color:var(--color-brand)] text-xs font-bold text-white">{title.split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>
        <span className="min-w-0 flex-1"><b className={`block truncate ${badge ? "" : "font-semibold"}`}>{title}</b><span className="block truncate text-xs text-mute">{sub}</span></span>
        <span className="flex shrink-0 flex-col items-end gap-1 text-[11px] text-mute">{when}{badge > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-black">{badge}</span>}</span>
      </Link>
    </li>
  );

  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Messages</h1>
      <p className="mb-4 text-sm text-mute">Write to the {org.kind === "supplier" ? "roofing companies you supply" : "suppliers you buy from and the customers who asked you for work"}. Everyone in {org.short}{org.short.endsWith("s") ? "'" : "'s"} office sees the same inbox.</p>
      <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <nav aria-label="Conversations" className={`surface p-2 ${chosen ? "max-lg:hidden" : ""}`}>
          <ul className="space-y-1">
            {convos.map((c) => { const p = other(c, meP); const last = c.messages.at(-1); return row(`${base}/inbox?c=${c.id}`, partyName(db, p), last ? `${fromUs(last) ? `${last.by === user.id ? "You" : last.name.split(" ")[0]}: ` : ""}${last.text}` : kindOf(db, p), unreadIn(c, meP), shown?.id === c.id, last ? short(last.at) : undefined); })}
            {!convos.length && <li className="px-3 py-4 text-sm text-mute">No conversations yet.</li>}
          </ul>
          {fresh.length > 0 && (
            <>
              <h2 className="mt-3 border-t border-edge/70 px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-mute">Start a conversation</h2>
              <ul className="space-y-1">{fresh.map((p) => row(`${base}/inbox?to=${partyKey(p)}`, partyName(db, p), kindOf(db, p), 0, !!target && partyKey(target) === partyKey(p)))}</ul>
            </>
          )}
        </nav>
        <div className={chosen ? "" : "max-lg:hidden"}>
          {chosen && <Link href={`${base}/inbox`} className="mb-2 inline-flex min-h-10 items-center text-sm font-semibold text-brand lg:hidden">← All messages</Link>}
          {shownWho ? (
            <Thread key={shown?.id ?? partyKey(shownWho)} conversationId={shown?.id} title={partyName(db, shownWho)} subtitle={kindOf(db, shownWho)} messages={msgs} unread={shown ? unreadIn(shown, meP) : 0} to={{ kind: "staff", key: partyKey(shownWho) }} />
          ) : (
            <section className="surface grid min-h-[20rem] place-items-center p-6 text-center text-mute">Pick someone on the left to start a conversation.</section>
          )}
        </div>
      </div>
    </>
  );
}
