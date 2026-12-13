import Link from "next/link";
import type { Metadata } from "next";
import { MessageCircle, PartyPopper, Share2 } from "lucide-react";
import { requireMe } from "@/lib/auth";
import { ago, clock } from "@/lib/format";
import { companyName } from "@/lib/biz/common";
import { feedFor, feedStats, firstName, ROLES, shortName, type FeedFilter } from "@/lib/biz/recruit";
import { ApplicantCard } from "@/components/careers/ApplicantCard";
import { ShortlistButton } from "@/components/biz/recruit/RecruitControls";
import { Stat } from "@/components/ui";
import type { Applicant } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Network feed · people looking for roofing work" };

/** Roofing companies: everyone on the D&G Roof Network who's looking for roofing work, plus who's been taken on. */
export default async function Feed({ searchParams }: { searchParams: Promise<{ role?: string; near?: string; list?: string }> }) {
  const { db, org } = await requireMe("roofer", ["owner", "office"]);
  const now = clock();
  const q = await searchParams;
  const role = q.role && q.role in ROLES ? (q.role as Applicant["role"]) : undefined;
  const f: FeedFilter = { role, near: q.near === "1", shortlist: q.list === "mine" };
  const items = feedFor(db, org, now, f);
  const s = feedStats(db, now);
  const myList = db.applicants.filter((a) => a.picks[org.id] && a.picks[org.id].stage !== "not_now" && a.status === "open").length;
  const href = (p: Partial<{ role: string; near: string; list: string }>) => {
    const u = new URLSearchParams();
    const next = { role: role ?? "", near: f.near ? "1" : "", list: f.shortlist ? "mine" : "", ...p };
    for (const [k, v] of Object.entries(next)) if (v) u.set(k, v);
    const str = u.toString();
    return str ? `/r/feed?${str}` : "/r/feed";
  };
  const chip = (to: string, label: string, on?: boolean) => (
    <Link key={label} href={to} aria-current={on ? "true" : undefined} className={`inline-flex min-h-10 items-center rounded-full px-3.5 text-sm font-semibold transition ${on ? "bg-brand text-white" : "border border-edge bg-card hover:border-brand"}`}>{label}</Link>
  );
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Network feed</h1>
        <p className="max-w-3xl text-sm text-mute">People looking for roofing work in Dumfries &amp; Galloway. They applied once and every company on the network sees them. Message someone and they get a text straight away.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Looking for work" value={String(s.looking)} sub="On the feed now" i={0} />
        <Stat label="New this week" value={String(s.newThisWeek)} tone={s.newThisWeek ? "good" : undefined} sub="Be first to say hello" i={1} />
        <Stat label="Apprentices" value={String(s.apprentices)} sub="Keen to learn the trade" i={2} />
        <Stat label="Your shortlist" value={String(myList)} href={href({ list: "mine" })} sub="Only you see it" i={3} />
      </div>

      <nav aria-label="Filter the feed" className="flex flex-wrap gap-2">
        {chip(href({ role: "", list: "" }), "Everyone", !role && !f.shortlist)}
        {(Object.keys(ROLES) as Applicant["role"][]).map((r) => chip(href({ role: r, list: "" }), ROLES[r], role === r))}
        {chip(href({ near: f.near ? "" : "1" }), f.near ? "✓ Within reach of us" : "Within reach of us", f.near)}
        {chip(href({ list: f.shortlist ? "" : "mine", role: "" }), "★ Our shortlist", f.shortlist)}
      </nav>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section aria-label="Feed" className="space-y-4">
          {items.length === 0 && (
            <div className="surface p-6 text-center text-sm text-mute">
              {f.shortlist ? "Nobody on your shortlist yet. Tap ★ Shortlist on anyone you like the look of." : "Nobody matches that right now. New applications show up here, and we tell you when someone near you applies."}
            </div>
          )}
          {items.map((it) => it.kind === "hired" ? (
            <article key={`h${it.a.id}`} className="surface flex items-center gap-3 p-4">
              <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-2xl bg-good-tint text-good"><PartyPopper size={20} /></span>
              <p className="min-w-0 flex-1 text-sm"><b>{shortName(it.a)}</b> from {it.a.town} has started {it.a.role === "apprentice" ? "an apprenticeship" : "work"} with <b>{it.by.id === org.id ? "you" : companyName(it.by)}</b>. Found through the network feed.<span className="block text-xs text-mute">{ago(it.at, now)}</span></p>
            </article>
          ) : (
            <ApplicantCard key={it.a.id} a={it.a} miles={it.miles} isNew={it.isNew} stage={it.mine?.stage} interested={it.interested}
              footer={<>
                <Link href={`/r/feed/${it.a.id}`} className="inline-flex min-h-11 items-center rounded-full border border-edge px-4 text-sm font-semibold hover:border-brand">View</Link>
                <ShortlistButton id={it.a.id} on={!!it.mine && it.mine.stage !== "not_now"} />
                <Link href={`/r/feed/${it.a.id}#message`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-white"><MessageCircle size={16} aria-hidden />Message {firstName(it.a)}</Link>
              </>} />
          ))}
        </section>
        <aside className="space-y-4">
          <section className="surface p-4 text-sm">
            <h2 className="flex items-center gap-2 font-bold"><Share2 size={16} aria-hidden />Know someone keen?</h2>
            <p className="mt-1 text-mute">Send them the careers page. One application reaches every roofing company on the network, and it&apos;s free.</p>
            <Link href="/careers" className="mt-2 inline-flex min-h-11 items-center font-semibold text-brand underline">Open the careers page</Link>
          </section>
          <section className="surface p-4 text-sm text-mute">
            <h2 className="font-bold text-ink">How it works</h2>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              <li>Your shortlist, stages and notes are private to {companyName(org)}.</li>
              <li>Phone numbers show only when the person allowed it. Otherwise message them here; they get a text.</li>
              <li>Mark someone hired and they leave the feed. The others talking to them are told.</li>
              <li>Applications come down after 90 days unless the person renews.</li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
