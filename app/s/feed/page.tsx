import type { Metadata } from "next";
import { requireMe } from "@/lib/auth";
import { clock, gbp } from "@/lib/format";
import { DAY } from "@/lib/engine";
import { companyName, seesMoney } from "@/lib/biz/common";
import { canPostDeals, canPostNews, dealCredits, dealLiveAt, postsFor } from "@/lib/biz/posts";
import { PostCard } from "@/components/biz/feed/PostCard";
import { PostComposer } from "@/components/biz/feed/PostComposer";
import { FeedTabs } from "@/components/biz/feed/FeedTabs";
import { Stat } from "@/components/ui";
import type { Org } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Network feed · your deals and the trade's news" };

/** Suppliers: post deals for roofing companies, see how they're doing, and read the network's news. */
export default async function SupplierFeed({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { db, org, user } = await requireMe("supplier", ["manager", "counter"]);
  const now = clock();
  const { tab: t } = await searchParams;
  const tab = t === "deals" || t === "news" ? t : "all";
  const posts = postsFor(db, org, now, tab === "deals" ? "deal" : tab === "news" ? "news" : undefined);
  const money = seesMoney(user.role);
  // How each of our deals is doing: orders placed under it, and what they'll be credited on statements
  const results = new Map<string, { orders: number; amount: number }>();
  for (const o of db.orders.filter((x) => x.supplierId === org.id && now - Date.parse(x.createdAt) < 120 * DAY)) {
    const seen = new Set<string>();
    for (const c of dealCredits(db, o)) {
      const r = results.get(c.postId) ?? { orders: 0, amount: 0 };
      if (!seen.has(c.postId)) { r.orders++; seen.add(c.postId); }
      r.amount = Math.round((r.amount + c.amount) * 100) / 100;
      results.set(c.postId, r);
    }
  }
  const mine = postsFor(db, org, now, "deal").filter((p) => p.orgId === org.id);
  const live = mine.filter((p) => dealLiveAt(p, now));
  const tot = [...results.values()].reduce((s, r) => ({ orders: s.orders + r.orders, amount: s.amount + r.amount }), { orders: 0, amount: 0 });
  const useful = db.posts.filter((p) => p.orgId === org.id && !p.removed).reduce((s, p) => s + p.useful.length, 0);
  const catalogue = db.products.filter((p) => p.supplierId === org.id && p.active !== false).map((p) => ({ sku: p.sku, name: p.name, unit: p.unit, price: money ? p.price : 0, category: p.category }));
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Network feed</h1>
        <p className="max-w-3xl text-sm text-mute">Post deals for the roofing companies on the network and see how they&apos;re doing. News from the trade and the network shows here too. Other suppliers never see your deals.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Your live deals" value={String(live.length)} href="/s/feed?tab=deals" tone={live.length ? "good" : undefined} i={0} />
        <Stat label="Orders under deals" value={String(tot.orders)} sub="Last 4 months" i={1} />
        <Stat label="Credited to roofers" value={money ? gbp(tot.amount) : "—"} sub={money ? "On monthly statements" : "Manager only"} i={2} />
        <Stat label="Useful taps" value={String(useful)} sub="On your posts" i={3} />
      </div>
      <FeedTabs base="/s/feed" tab={tab} tabs={[["all", "Everything", "All"], ["deals", "Your deals"], ["news", "News"]]} />
      <section aria-label="Feed" className="max-w-3xl space-y-4">
        {canPostNews(org, user.role) && <PostComposer canDeal={canPostDeals(org, user.role)} products={catalogue} showPrices={money} who={companyName(org)} />}
        {posts.length === 0 && <div className="surface p-6 text-center text-sm text-mute">{tab === "deals" ? "No deals yet. Post one above: it goes straight to the roofers who buy from you." : "Nothing here yet."}</div>}
        {posts.map((p) => <PostCard key={p.id} post={p} poster={db.orgs.find((o) => o.id === p.orgId) as Org} viewer={{ org, role: user.role }} products={db.products} now={now} results={p.orgId === org.id && p.kind === "deal" ? results.get(p.id) ?? { orders: 0, amount: 0 } : undefined} />)}
      </section>
    </div>
  );
}
