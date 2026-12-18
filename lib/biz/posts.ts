// The Network feed's posts: suppliers' deals and news from companies and the network. Pure functions over the Db.
//
// Deals don't change order prices. Anything a roofing company orders from that supplier while the deal runs is credited
// on the monthly statement as its own line ("Deal: 10% off ridge…"), so every page that shows trade prices stays right
// and the roofer sees exactly what they saved.
import { z } from "zod";
import type { Db, Order, Org, Post, PostDeal, Product } from "../types";
import { DAY, effectiveLines } from "../engine";
import { ymd } from "../format";
import { JOB_TYPE_LABEL } from "./common";

const r2 = (n: number) => Math.round(n * 100) / 100;
export const MAX_DEAL_DAYS = 90;
export const MAX_POSTS_A_DAY = 10;
export const NEWS_DAYS = 120; // news drops off the feed after this
export const ENDED_SHOWN_DAYS = 30; // the poster (and the network) still see an ended deal this long

// ---------------- The form ----------------

export const PostForm = z.object({
  kind: z.enum(["deal", "news"]),
  title: z.string().trim().min(4, "Give it a short headline.").max(90, "Keep the headline under 90 characters."),
  body: z.string().trim().max(1000, "Keep it under 1,000 characters.").default(""),
  link: z.string().trim().max(300).refine((s) => s === "" || /^https:\/\/[^\s/]+\.[^\s]+$/.test(s), "Links must start with https://").default(""),
  skus: z.array(z.string().trim().min(1).max(60)).max(12, "A deal can cover up to 12 products.").default([]),
  offKind: z.enum(["percent", "price", "none"]).default("none"),
  offValue: z.coerce.number().min(0).max(100_000).default(0),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the last day of the deal.").optional(),
});
export type PostInput = z.infer<typeof PostForm>;

/** Checks a deal against the supplier's own catalogue. Returns the deal, or the reason it can't go up. */
export function checkDeal(db: Db, supplierId: string, v: PostInput, now: number): PostDeal | string {
  const skus = [...new Set(v.skus)];
  if (!skus.length) return "Pick at least one of your products for the deal.";
  const products = skus.map((s) => db.products.find((p) => p.supplierId === supplierId && p.sku === s && p.active !== false));
  if (products.some((p) => !p)) return "One of those products isn't in your catalogue.";
  const today = ymd(now);
  if (!v.endsOn || v.endsOn < today) return "The last day can't be in the past.";
  if (v.endsOn > ymd(now + MAX_DEAL_DAYS * DAY)) return `Deals can run for up to ${MAX_DEAL_DAYS} days.`;
  if (v.offKind === "percent") {
    if (!(v.offValue >= 1 && v.offValue <= 75)) return "Pick a discount between 1% and 75%.";
    return { skus, off: { kind: "percent", value: Math.round(v.offValue * 10) / 10 }, endsOn: v.endsOn };
  }
  if (v.offKind === "price") {
    if (skus.length !== 1) return "A deal price is for one product. For several, use a % off.";
    const p = products[0]!;
    if (!(v.offValue > 0 && v.offValue < p.price)) return `The deal price must be below the usual £${p.price.toFixed(2)} per ${p.unit}.`;
    return { skus, off: { kind: "price", value: r2(v.offValue) }, endsOn: v.endsOn };
  }
  return { skus, off: { kind: "none" }, endsOn: v.endsOn };
}

// ---------------- Deals ----------------

/** £ off one unit at the usual price. */
export function unitOff(d: PostDeal, price: number): number {
  if (d.off.kind === "percent") return r2((price * d.off.value) / 100);
  if (d.off.kind === "price") return Math.max(0, r2(price - d.off.value));
  return 0;
}

/** Was this deal running at time t (ms)? Started, not past its last day (UK date), not ended early or taken down. */
export function dealLiveAt(p: Post, t: number): boolean {
  if (p.kind !== "deal" || !p.deal) return false;
  if (Date.parse(p.createdAt) > t) return false;
  if (ymd(t) > p.deal.endsOn) return false;
  if (p.deal.endedAt && Date.parse(p.deal.endedAt) <= t) return false;
  if (p.removed && Date.parse(p.removed.at) <= t) return false;
  return true;
}

/** "10% off", "£4.10 per ridge", or "" for deals without a price cut. */
export function offLabel(d: PostDeal, products: Pick<Product, "unit">[] = []): string {
  if (d.off.kind === "percent") return `${d.off.value}% off`;
  if (d.off.kind === "price") return `£${d.off.value.toFixed(2)}${products[0] ? ` per ${products[0].unit}` : ""}`;
  return "";
}

export type DealCredit = { postId: string; title: string; sku: string; name: string; unit: string; qty: number; each: number; amount: number };

/** What an order saves under the supplier's deals (the best one per product), by what actually left the yard. */
export function dealCredits(db: Db, o: Order): DealCredit[] {
  const posts = (db.posts ?? []).filter((p) => p.kind === "deal" && p.orgId === o.supplierId);
  if (!posts.length || o.status === "cancelled") return [];
  const t = Date.parse(o.createdAt);
  const live = posts.filter((p) => dealLiveAt(p, t));
  const out = new Map<string, DealCredit>();
  for (const e of o.lines.flatMap(effectiveLines)) {
    const prod = db.products.find((p) => p.supplierId === o.supplierId && p.sku === e.sku);
    if (!prod) continue;
    let best: { post: Post; each: number } | null = null;
    for (const post of live) {
      if (!post.deal!.skus.includes(e.sku)) continue;
      const each = unitOff(post.deal!, prod.price);
      if (each > (best?.each ?? 0)) best = { post, each };
    }
    if (!best) continue;
    const key = `${best.post.id}|${e.sku}`;
    const c = out.get(key) ?? { postId: best.post.id, title: best.post.title, sku: e.sku, name: prod.name, unit: prod.unit, qty: 0, each: best.each, amount: 0 };
    c.qty += e.qty;
    c.amount = r2(c.qty * c.each);
    out.set(key, c);
  }
  return [...out.values()].filter((c) => c.amount > 0);
}

/** The deal (if any) on one of a supplier's products right now, for "Deal" badges. */
export function liveDealOn(db: Db, supplierId: string, sku: string, now: number): Post | undefined {
  return (db.posts ?? []).find((p) => p.orgId === supplierId && p.deal?.skus.includes(sku) && dealLiveAt(p, now));
}

// ---------------- What each company sees ----------------

export type FeedTab = "all" | "deals" | "news" | "people";

/** Posts a company sees: deals are for roofing companies (a supplier sees only its own), news is for everyone. */
export function postsFor(db: Db, viewer: Org, now: number, only?: "deal" | "news"): Post[] {
  return (db.posts ?? []).filter((p) => {
    if (p.removed) return false;
    if (only && p.kind !== only) return false;
    if (p.kind === "news") return now - Date.parse(p.createdAt) < NEWS_DAYS * DAY;
    const mine = p.orgId === viewer.id || viewer.kind === "platform";
    if (viewer.kind === "supplier" && !mine) return false;
    if (dealLiveAt(p, now)) return true;
    return mine && now - Date.parse(p.deal?.endedAt ?? `${p.deal?.endsOn}T23:59:59Z`) < ENDED_SHOWN_DAYS * DAY;
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const canPostDeals = (org: Org, role: string) => org.kind === "supplier" && role === "manager";
export const canPostNews = (org: Org, role: string) =>
  (org.kind === "supplier" && (role === "manager" || role === "counter")) || (org.kind === "roofer" && (role === "owner" || role === "office")) || org.kind === "platform";

/** Where a company's people see the feed. */
export const feedHref = (org: Pick<Org, "kind">) => (org.kind === "supplier" ? "/s/feed" : org.kind === "platform" ? "/admin/feed" : "/r/feed");

// ---------------- Telling people ----------------

function note(db: Db, org: Org, text: string, href: string, at: string) {
  const roles = org.kind === "supplier" ? ["manager", "counter"] : org.kind === "roofer" ? ["owner", "office"] : undefined;
  db.notifications.unshift({ id: `pn${(++db.counters.id).toString(36)}`, at, orgId: org.id, ...(roles ? { roles: roles as never } : {}), text, href, level: "info", readBy: [] });
}

/**
 * A new deal goes to the roofing companies that buy from that supplier (ordered in the last 6 months); everyone else
 * still sees it on the feed. The network's own news goes to every company. Companies' news just appears on the feed.
 * Returns how many companies were told. Mutates db.
 */
export function announcePost(db: Db, post: Post, at: string): number {
  const from = db.orgs.find((o) => o.id === post.orgId);
  if (!from) return 0;
  const name = from.name.replace(/ \(demo\)$/, "");
  let to: Org[] = [];
  let text = "";
  if (post.kind === "deal" && post.deal) {
    const since = Date.parse(at) - 182 * DAY;
    const buyers = new Set(db.orders.filter((o) => o.supplierId === from.id && Date.parse(o.createdAt) >= since).map((o) => o.rooferId));
    to = db.orgs.filter((o) => o.kind === "roofer" && buyers.has(o.id));
    const off = offLabel(post.deal, db.products.filter((p) => p.supplierId === from.id && post.deal!.skus.includes(p.sku)));
    text = `🏷️ ${from.short} deal: ${post.title}${off && !post.title.includes(off) ? ` (${off})` : ""}. Last day ${dayLabel(post.deal.endsOn)}.`;
  } else if (from.kind === "platform") {
    to = db.orgs.filter((o) => o.kind === "roofer" || o.kind === "supplier");
    text = `📣 ${name}: ${post.title}`;
  }
  for (const o of to) note(db, o, text, `${feedHref(o)}?tab=${post.kind === "deal" ? "deals" : "news"}#${post.id}`, at);
  return to.length;
}

export const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" });

// ---------------- Demo ----------------

/**
 * Demo only, once: a welcome from the network, a safety reminder, a deal from each of the first suppliers (marked as
 * samples), and a roofing company's "job done" from its own demo jobs. Prices come from the demo catalogue.
 */
export function seedPosts(db: Db, now: number) {
  db.posts ??= [];
  const iso = (days: number, h = 0) => new Date(now - days * DAY - h * 3_600_000).toISOString();
  const id = () => `po${(++db.counters.id).toString(36)}`;
  const platform = db.orgs.find((o) => o.kind === "platform");
  const suppliers = db.orgs.filter((o) => o.kind === "supplier");
  const roofers = db.orgs.filter((o) => o.kind === "roofer");
  const posts: Post[] = [];
  const who = (orgId: string, role: string) => { const u = db.users.find((x) => x.orgId === orgId && x.role === role); return { by: u?.id ?? "", byName: u?.name ?? "" }; };
  if (platform) {
    posts.push({ id: id(), orgId: platform.id, ...who(platform.id, "platform"), kind: "news", title: "Welcome to the Network feed",
      body: "Deals from your suppliers, news from roofing companies across Dumfries & Galloway, and people looking for roofing work, all in one place. Tap Useful on anything that helps, and Report anything that shouldn't be here.",
      createdAt: iso(6), useful: roofers.slice(0, 3).map((o) => o.id) });
    posts.push({ id: id(), orgId: platform.id, ...who(platform.id, "platform"), kind: "news", title: "Frosty mornings: check before you climb",
      body: "Ice on ladders, boards and slates catches people out every winter. Check ladder feet and ties, keep boards clear and don't work on a frosted roof. Log your checks in Safety so the whole crew can see them.",
      createdAt: iso(2, 5), useful: roofers.slice(0, 2).map((o) => o.id) });
  }
  const deals: [string, string, string, number][] = [
    ["Ridge & verge", "10% off ridge and verge", "On the ridge tiles, dry ridge kits and verge units below. Order through the app as normal: the 10% comes off your monthly statement as its own line.", 10],
    ["Membranes & felt", "8% off membranes and felt", "Stock up before the new year. Order as normal and the discount is taken off your monthly statement.", 8],
  ];
  suppliers.slice(0, 2).forEach((s, i) => {
    const [cat, title, body, pct] = deals[i];
    const skus = db.products.filter((p) => p.supplierId === s.id && p.category === cat && p.active !== false).slice(0, 4).map((p) => p.sku);
    if (!skus.length) return;
    posts.push({ id: id(), orgId: s.id, ...who(s.id, "manager"), kind: "deal", title, body, createdAt: iso(i ? 1 : 3, 2),
      deal: { skus, off: { kind: "percent", value: pct }, endsOn: ymd(now + (i ? 18 : 12) * DAY) }, useful: roofers.slice(0, 4 - i).map((o) => o.id), sample: true });
  });
  if (suppliers[2]) {
    const s = suppliers[2];
    const skus = db.products.filter((p) => p.supplierId === s.id && p.category === "Timber").slice(0, 3).map((p) => p.sku);
    if (skus.length) posts.push({ id: id(), orgId: s.id, ...who(s.id, "manager"), kind: "deal", title: "Free delivery on timber orders this week",
      body: "Any timber order placed in the app this week, delivered free within 20 miles of the yard.", createdAt: iso(0, 6),
      deal: { skus, off: { kind: "none" }, endsOn: ymd(now + 5 * DAY) }, useful: [], sample: true });
  }
  const cairn = roofers.find((o) => o.id === "cairn") ?? roofers[0];
  const done = cairn && db.jobs.filter((j) => j.rooferId === cairn.id && j.status === "complete" && j.completedAt).sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))[0];
  if (cairn && done) {
    posts.push({ id: id(), orgId: cairn.id, ...who(cairn.id, "owner"), kind: "news", title: `Job done: ${JOB_TYPE_LABEL[done.type].toLowerCase()} in ${done.town}`,
      body: `Another one finished and signed off by the customer. Thanks to the crew, and to ${suppliers[0]?.short ?? "our supplier"} for getting the materials to site on time.`,
      createdAt: iso(1, 9), useful: suppliers.slice(0, 1).map((o) => o.id), sample: true });
  }
  db.posts.push(...posts);
}
