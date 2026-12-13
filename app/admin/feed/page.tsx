import type { Metadata } from "next";
import { requireMe } from "@/lib/auth";
import { ago, clock } from "@/lib/format";
import { dealLiveAt, postsFor } from "@/lib/biz/posts";
import { feedStats } from "@/lib/biz/recruit";
import { PostCard } from "@/components/biz/feed/PostCard";
import { PostComposer } from "@/components/biz/feed/PostComposer";
import { FeedTabs } from "@/components/biz/feed/FeedTabs";
import { Stat } from "@/components/ui";
import type { Org } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Network feed · the network's view" };

/** The network owner: post news to every company, and look after the feed (reports, take-downs). */
export default async function AdminFeed({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { db, org, user } = await requireMe("platform");
  const now = clock();
  const { tab: t } = await searchParams;
  const tab = t === "deals" || t === "news" || t === "reported" || t === "removed" ? t : "all";
  const reported = db.posts.filter((p) => !p.removed && (p.reports?.length ?? 0) > 0);
  const removed = db.posts.filter((p) => p.removed).sort((a, b) => b.removed!.at.localeCompare(a.removed!.at));
  const posts = tab === "reported" ? reported : tab === "removed" ? [] : postsFor(db, org, now, tab === "deals" ? "deal" : tab === "news" ? "news" : undefined);
  const s = feedStats(db, now);
  const orgOf = (id: string) => db.orgs.find((o) => o.id === id) as Org;
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Network feed</h1>
        <p className="max-w-3xl text-sm text-mute">Your news goes to every company on the network. You see every supplier&apos;s deals, and anything a company reports.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Live deals" value={String(postsFor(db, org, now, "deal").filter((p) => dealLiveAt(p, now)).length)} i={0} />
        <Stat label="News posts" value={String(postsFor(db, org, now, "news").length)} sub="Last 4 months" i={1} />
        <Stat label="Reported" value={String(reported.length)} tone={reported.length ? "bad" : "good"} href="/admin/feed?tab=reported" i={2} />
        <Stat label="Looking for work" value={String(s.looking)} sub={`${s.hired} taken on so far`} i={3} />
      </div>
      <FeedTabs base="/admin/feed" tab={tab} tabs={[["all", "Everything", "All"], ["deals", "Deals"], ["news", "News"], ["reported", `Reported${reported.length ? ` · ${reported.length}` : ""}`], ["removed", "Taken down", "Removed"]]} />
      <section aria-label="Feed" className="max-w-3xl space-y-4">
        {tab === "all" || tab === "news" ? <PostComposer canDeal={false} who="the network" /> : null}
        {tab === "removed" ? (
          removed.length ? (
            <ul className="surface divide-y divide-edge p-0">
              {removed.map((p) => <li key={p.id} className="px-4 py-3 text-sm"><b>{p.title}</b> · {orgOf(p.orgId)?.name.replace(/ \(demo\)$/, "")}<span className="block text-xs text-mute">Taken down {ago(p.removed!.at, now)} by {p.removed!.by}{p.removed!.why ? `: ${p.removed!.why}` : ""}</span></li>)}
            </ul>
          ) : <div className="surface p-6 text-center text-sm text-mute">Nothing has been taken down.</div>
        ) : posts.length === 0 ? (
          <div className="surface p-6 text-center text-sm text-mute">{tab === "reported" ? "No reports. All clear." : "Nothing here yet."}</div>
        ) : posts.map((p) => <PostCard key={p.id} post={p} poster={orgOf(p.orgId)} viewer={{ org, role: user.role }} products={db.products} now={now} />)}
      </section>
    </div>
  );
}
