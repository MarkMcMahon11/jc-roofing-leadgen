import Link from "next/link";
import type { Metadata } from "next";
import { getDb } from "@/lib/store";
import { findMe } from "@/lib/biz/homeowner";
import { convoWith, homeParty, orgParty, roofersForHome, unreadIn } from "@/lib/biz/inbox";
import { HomeShell } from "@/components/HomeShell";
import { Thread, type ThreadMsg } from "@/components/biz/inbox/Thread";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Messages · D&G Roof Network", robots: { index: false } };

/** The homeowner's messages with the roofers they asked for work (no login yet: this browser holds the key). */
export default async function Messages({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const db = await getDb();
  const me = await findMe(db);
  const roofers = me ? roofersForHome(db, me.id) : [];
  if (!me || !roofers.length) {
    return (
      <HomeShell active="messages">
        <section className="surface rise mx-auto max-w-xl p-6 text-center">
          <h1 className="text-2xl font-bold">Messages</h1>
          <p className="mt-2 text-mute">Once you&apos;ve asked a roofer for work on this device, you can message them here.</p>
          <Link href="/find" className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-brand px-5 font-semibold text-white">Find a verified roofer</Link>
        </section>
      </HomeShell>
    );
  }
  const meP = homeParty(me.id);
  const { r } = await searchParams;
  const pickId = r && roofers.includes(r) ? r : (roofers.find((id) => convoWith(db, meP, orgParty(id))) ?? roofers[0]);
  const org = db.orgs.find((o) => o.id === pickId)!;
  const convo = convoWith(db, meP, orgParty(org.id));
  const msgs: ThreadMsg[] = (convo?.messages ?? []).map((m) => ({ id: m.id, at: m.at, mine: m.from.kind === "home", name: m.from.kind === "home" ? "You" : `${m.name} · ${org.short}`, text: m.text }));
  return (
    <HomeShell active="messages">
      <h1 className="mb-1 text-2xl font-bold">Messages</h1>
      <p className="mb-4 text-sm text-mute">Write to the roofers you asked for work. They reply here.</p>
      {roofers.length > 1 && (
        <nav aria-label="Roofers" className="mb-3 flex flex-wrap gap-2">
          {roofers.map((id) => {
            const o = db.orgs.find((x) => x.id === id)!;
            const c = convoWith(db, meP, orgParty(id));
            const n = c ? unreadIn(c, meP) : 0;
            return <Link key={id} href={`/me/messages?r=${id}`} aria-current={id === org.id ? "page" : undefined} className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-3 text-sm font-semibold ${id === org.id ? "border-[color:var(--color-brand)] bg-brand-tint" : "border-edge"}`}>{o.name.replace(/ \(demo\)$/, "")}{n > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-black">{n}</span>}</Link>;
          })}
        </nav>
      )}
      <Thread key={org.id} conversationId={convo?.id} title={org.name.replace(/ \(demo\)$/, "")} subtitle={`Verified roofer · ${org.town}`} messages={msgs} unread={convo ? unreadIn(convo, meP) : 0} to={{ kind: "home", rooferId: org.id }} />
    </HomeShell>
  );
}
