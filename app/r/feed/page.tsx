import Link from "next/link";
import type { Metadata } from "next";
import { MessageCircle, PartyPopper, Share2 } from "lucide-react";
import { requireMe } from "@/lib/auth";
import { ago, clock } from "@/lib/format";
import { companyName } from "@/lib/biz/common";
import { feedFor, feedStats, firstName, ROLES, shortName, type FeedFilter, type FeedItem } from "@/lib/biz/recruit";
import { canPostNews, postsFor, type FeedTab } from "@/lib/biz/posts";
import { ApplicantCard } from "@/components/careers/ApplicantCard";
import { ShortlistButton } from "@/components/biz/recruit/RecruitControls";
import { PostCard } from "@/components/biz/feed/PostCard";
import { PostComposer } from "@/components/biz/feed/PostComposer";
import { FeedTabs } from "@/components/biz/feed/FeedTabs";
import { Stat } from "@/components/ui";
import type { Applicant, Org, Post } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Network feed · deals, news and people looking for work" };

/** Roofing companies: suppliers' deals, news from the trade and the network, and people looking for roofing work. */
export default async function Feed({ searchParams }: { searchParams: Promise<{ tab?: string; role?: string; near?: string; list?: string }> }) {
  const { db, org, user } = await requireMe("roofer", ["owner", "office"]);
  const now = clock();
  const q = await searchParams;
  const tab: FeedTab = q.tab === "deals" || q.tab === "news" || q.tab === "people" ? q.tab : q.list || q.role || q.near ? "people" : "all";
  const role = q.role && q.role in ROLES ? (q.role as Applicant["role"]) : undefined;
  const f: FeedFilter = { role, near: q.near === "1", shortlist: q.list === "mine" };
  const people = tab === "people" ? feedFor(db, org, now, f) : tab === "all" ? feedFor(db, org, now) : tab === "news" ? feedFor(db, org, now).filter((i) => i.kind === "hired") : [];
  const posts = tab === "people" ? [] : postsFor(db, org, now, tab === "deals" ? "deal" : tab === "news" ? "news" : undefined);
  type Row = { at: string; post?: Post; person?: FeedItem };
  const rows: Row[] = [...posts.map((p) => ({ at: p.createdAt, post: p })), ...people.map((i) => ({ at: i.at, person: i }))].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60);
  const s = feedStats(db, now);
  const deals = postsFor(db, org, now, "deal").length;
  const myList = db.applicants.filter((a) => a.picks[org.id] && a.picks[org.id].stage !== "not_now" && a.status === "open").length;
  const orgOf = (id: string) => db.orgs.find((o) => o.id === id) as Org;
  const href = (p: Partial<{ role: string; near: string; list: string }>) => {
    const u = new URLSearchParams({ tab: "people" });
    const next = { role: role ?? "", near: f.near ? "1" : "", list: f.shortlist ? "mine" : "", ...p };
    for (const [k, v] of Object.entries(next)) if (v) u.set(k, v);
    return `/r/feed?${u}`;
  };
  const chip = (to: string, label: string, on?: boolean) => (
    <Link key={label} href={to} aria-current={on ? "true" : undefined} className={`inline-flex min-h-10 items-center rounded-full px-3.5 text-sm font-semibold transition ${on ? "bg-brand text-white" : "border border-edge bg-card hover:border-brand"}`}>{label}</Link>
  );
  const person = (it: FeedItem) => it.kind === "hired" ? (
    <article key={`h${it.a.id}`} className="surface flex items-center gap-3 p-4">
      <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-2xl bg-good-tint text-good"><PartyPopper size={20} /></span>
      <p className="min-w-0 flex-1 text-sm"><b>{shortName(it.a)}</b> from {it.a.town} has started {it.a.role === "apprentice" ? "an apprenticeship" : "work"} with <b>{it.by.id === org.id ? "you" : companyName(it.by)}</b>. Found through the network feed.<span className="block text-xs text-mute">{ago(it.at, now)}</span></p>
    </article>
  ) : (
    <ApplicantCard key={it.a.id} a={it.a} miles={it.miles} isNew={it.isNew} stage={it.mine?.stage} interested={it.interested} cv={!!it.a.cv}
      footer={<>
        <Link href={`/r/feed/${it.a.id}`} className="inline-flex min-h-11 items-center rounded-full border border-edge px-4 text-sm font-semibold hover:border-brand">View</Link>
        <ShortlistButton id={it.a.id} on={!!it.mine && it.mine.stage !== "not_now"} />
        <Link href={`/r/feed/${it.a.id}#message`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-white"><MessageCircle size={16} aria-hidden />Message {firstName(it.a)}</Link>
      </>} />
  );
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Network feed</h1>
        <p className="max-w-3xl text-sm text-mute">Deals from suppliers, news from the trade, and people looking for roofing work in Dumfries &amp; Galloway.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Live deals" value={String(deals)} href="/r/feed?tab=deals" tone={deals ? "good" : undefined} sub="Off your monthly statement" i={0} />
        <Stat label="Looking for work" value={String(s.looking)} href="/r/feed?tab=people" sub="On the feed now" i={1} />
        <Stat label="New this week" value={String(s.newThisWeek)} sub="Be first to say hello" i={2} />
        <Stat label="Your shortlist" value={String(myList)} href={href({ list: "mine" })} sub="Only you see it" i={3} />
      </div>
      <FeedTabs base="/r/feed" tab={tab} tabs={[["all", "Everything", "All"], ["deals", `Deals${deals ? ` · ${deals}` : ""}`], ["news", "News"], ["people", "Looking for work", "People"]]} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section aria-label="Feed" className="space-y-4">
          {tab !== "people" && tab !== "deals" && canPostNews(org, user.role) && <PostComposer canDeal={false} who={companyName(org)} />}
          {tab === "people" && (
            <nav aria-label="Filter people" className="flex flex-wrap gap-2">
              {chip(href({ role: "", list: "" }), "Everyone", !role && !f.shortlist)}
              {(Object.keys(ROLES) as Applicant["role"][]).map((r) => chip(href({ role: r, list: "" }), ROLES[r], role === r))}
              {chip(href({ near: f.near ? "" : "1" }), f.near ? "✓ Within reach of us" : "Within reach of us", f.near)}
              {chip(href({ list: f.shortlist ? "" : "mine", role: "" }), "★ Our shortlist", f.shortlist)}
            </nav>
          )}
          {rows.length === 0 && (
            <div className="surface p-6 text-center text-sm text-mute">
              {tab === "deals" ? "No live deals right now. When a supplier posts one, it shows here and you get a notice if you buy from them."
                : tab === "people" ? (f.shortlist ? "Nobody on your shortlist yet. Tap ★ Shortlist on anyone you like the look of." : "Nobody matches that right now. We tell you when someone near you applies.")
                : "Nothing here yet. Share some news to get it going."}
            </div>
          )}
          {rows.map((r) => r.post ? <PostCard key={r.post.id} post={r.post} poster={orgOf(r.post.orgId)} viewer={{ org, role: user.role }} products={db.products} now={now} /> : person(r.person!))}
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
              <li><b className="text-ink">Deals:</b> order as normal before the last day. The saving comes off your monthly statement as its own line.</li>
              <li><b className="text-ink">News:</b> anything useful for the trade. Tap Useful, or Report anything that shouldn&apos;t be here.</li>
              <li><b className="text-ink">People:</b> your shortlist, stages and notes are private to {companyName(org)}. Message someone and they get a text.</li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
