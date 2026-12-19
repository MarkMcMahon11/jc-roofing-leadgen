import Link from "next/link";
import type { Metadata } from "next";
import { Eye, HeartHandshake, MessageCircle, PartyPopper } from "lucide-react";
import { getDb } from "@/lib/store";
import { TOWN_NAMES } from "@/lib/geo";
import { clock } from "@/lib/format";
import { companyName } from "@/lib/biz/common";
import { daysLeft, interestedIn, isLive, nearbyRoofers } from "@/lib/biz/recruit";
import { findApplicant } from "@/lib/biz/applicant";
import { applicantParty, mine, other, unreadIn } from "@/lib/biz/inbox";
import { CareersShell } from "@/components/careers/CareersShell";
import { ApplicantCard } from "@/components/careers/ApplicantCard";
import { ApplyForm } from "@/components/careers/ApplyForm";
import { MyApplicationControls } from "@/components/careers/MyApplicationControls";
import { MyCvCard } from "@/components/careers/MyCvCard";
import { Thread, type ThreadMsg } from "@/components/biz/inbox/Thread";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My application · D&G Roof Network", robots: { index: false } };

/** The applicant's private page: who's interested, messages with companies, and their own controls. */
export default async function MyApplication({ searchParams }: { searchParams: Promise<{ c?: string; welcome?: string; edit?: string }> }) {
  const db = await getDb();
  const me = await findApplicant(db);
  if (!me) {
    return (
      <CareersShell active="me">
        <section className="surface rise mx-auto max-w-xl p-6 text-center">
          <h1 className="text-2xl font-bold">My application</h1>
          <p className="mt-2 text-mute">Open your application from the private link we texted you. Or, if you haven&apos;t applied yet, it takes 3 minutes.</p>
          <Link href="/careers#apply" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-brand px-5 font-semibold text-white">Apply for roofing work</Link>
        </section>
      </CareersShell>
    );
  }
  const now = clock();
  const { c, welcome, edit } = await searchParams;
  const meP = applicantParty(me.id);
  const convos = mine(db, meP).map((cv) => ({ cv, org: db.orgs.find((o) => o.id === other(cv, meP).id) })).filter((x) => x.org);
  const pick = convos.find((x) => x.org!.id === c) ?? convos[0];
  const interested = interestedIn(db, me);
  const live = isLive(me, now);
  const expired = me.status === "open" && !live;
  const unread = convos.reduce((s, x) => s + unreadIn(x.cv, meP), 0);
  const hiredBy = me.hiredBy && me.hiredBy !== "elsewhere" ? db.orgs.find((o) => o.id === me.hiredBy) : undefined;
  const near = nearbyRoofers(db, me).length;
  const companies = [...new Set([...convos.map((x) => x.org!.id), ...interested])].map((id) => db.orgs.find((o) => o.id === id)).filter((o) => o?.kind === "roofer").map((o) => ({ id: o!.id, name: companyName(o!) }));
  const msgs: ThreadMsg[] = pick ? pick.cv.messages.map((m) => ({ id: m.id, at: m.at, mine: m.from.kind === "applicant", name: m.from.kind === "applicant" ? "You" : `${m.name} · ${companyName(pick.org!)}`, text: m.text })) : [];

  const status = me.status === "hired"
    ? { tone: "bg-good-tint text-good", text: hiredBy ? `You found work with ${companyName(hiredBy)}. Congratulations!` : "You found work. Congratulations!", sub: "Your application is off the feed. Put it back up any time you're looking again." }
    : live ? { tone: "bg-good-tint text-good", text: "Live on the network feed", sub: `Roofing companies can see you for another ${daysLeft(me, now)} day${daysLeft(me, now) === 1 ? "" : "s"}.` }
    : expired ? { tone: "bg-warn-tint text-warn", text: "Hidden: your 90 days are up", sub: "Put it back up to be seen again." }
    : { tone: "bg-warn-tint text-warn", text: "Hidden from companies", sub: "You hid your application. Companies you're already talking to can still message you." };

  return (
    <CareersShell active="me" hasApplication>
      {welcome && (
        <section className="hero rise mb-5 px-5 py-6 sm:px-8" aria-live="polite">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-white/75"><PartyPopper size={16} aria-hidden />You&apos;re on the network</p>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Nice one, {me.name.split(" ")[0]}. Your application is live.</h1>
          <p className="mt-2 max-w-2xl text-white/85">We&apos;ve told {near} roofing compan{near === 1 ? "y" : "ies"} within reach of {me.town}, and every company on the network can see you on their feed. When one messages you, we&apos;ll text you a link back to this page.</p>
        </section>
      )}
      {!welcome && <h1 className="mb-4 text-2xl font-bold">My application</h1>}

      <div className={`mb-5 rounded-2xl px-4 py-3 ${status.tone}`} role="status">
        <b className="block">{status.text}</b>
        <span className="text-sm opacity-90">{status.sub}</span>
      </div>

      <ul className="mb-5 grid grid-cols-3 gap-3 text-center">
        {[
          { icon: Eye, n: (me.seenBy ?? []).length, label: "companies looked" },
          { icon: HeartHandshake, n: interested.length, label: "interested" },
          { icon: MessageCircle, n: unread, label: "unread messages" },
        ].map((x) => (
          <li key={x.label} className="surface p-3">
            <x.icon size={18} aria-hidden className="mx-auto text-brand" />
            <b className="mt-1 block text-2xl tabular">{x.n}</b>
            <span className="text-xs text-mute">{x.label}</span>
          </li>
        ))}
      </ul>

      {edit ? (
        <section id="edit" className="scroll-mt-24">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-xl font-bold">Change my application</h2>
            <Link href="/careers/me" className="inline-flex min-h-11 items-center rounded-full border border-edge px-4 text-sm font-semibold">Done</Link>
          </div>
          <ApplyForm towns={TOWN_NAMES} mode="edit" initial={{ name: me.name, phone: me.phone, email: me.email, town: me.town, ageBand: me.ageBand, role: me.role, experience: me.experience, skills: me.skills, tickets: me.tickets, hours: me.hours, start: me.start, travel: me.travel, about: me.about, showPhone: me.showPhone }} hasCv={!!me.cv} />
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <section aria-label="Messages">
            <h2 className="mb-2 text-lg font-bold">Messages from roofing companies</h2>
            {convos.length === 0 ? (
              <div className="surface p-5 text-sm text-mute">
                <p><b className="text-ink">No messages yet.</b> When a roofing company gets in touch, it shows up here and we text you{me.email ? " and email you" : ""}.</p>
                <p className="mt-2">Tip: a clear few lines about yourself gets more replies. You can change your application any time.</p>
              </div>
            ) : (
              <>
                {convos.length > 1 && (
                  <nav aria-label="Companies" className="mb-3 flex flex-wrap gap-2">
                    {convos.map(({ cv, org }) => {
                      const n = unreadIn(cv, meP);
                      const on = org!.id === pick!.org!.id;
                      return <Link key={cv.id} href={`/careers/me?c=${org!.id}`} aria-current={on ? "page" : undefined} className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-3 text-sm font-semibold ${on ? "border-[color:var(--color-brand)] bg-brand-tint" : "border-edge"}`}>{companyName(org!)}{n > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-black">{n}</span>}</Link>;
                    })}
                  </nav>
                )}
                <Thread key={pick!.org!.id} conversationId={pick!.cv.id} title={companyName(pick!.org!)} subtitle={`Roofing company · ${pick!.org!.town}`} messages={msgs} unread={unreadIn(pick!.cv, meP)} to={{ kind: "applicant", orgId: pick!.org!.id }} />
                <p className="mt-2 text-xs text-mute">Only you and {companyName(pick!.org!)} can see this conversation. {me.showPhone ? "Companies can see your mobile number too." : "Your mobile number stays private unless you share it."}</p>
              </>
            )}
          </section>
          <aside className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-mute">How companies see you</p>
              <ApplicantCard a={me} full clamp={false} cv={!!me.cv} />
            </div>
            <MyCvCard cv={me.cv && { kind: me.cv.kind, size: me.cv.size, sample: me.cv.sample }} />
            <section className="surface p-4">
              <MyApplicationControls status={me.status} expired={expired} companies={companies} onEdit="/careers/me?edit=1#edit" />
            </section>
            <p className="text-xs text-mute">Keep this page private. It&apos;s opened by the link we texted you, so anyone with that link can see it.</p>
          </aside>
        </div>
      )}
    </CareersShell>
  );
}
