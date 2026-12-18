import { describe, expect, it } from "vitest";
import type { Db, Order, Post } from "../types";
import { announcePost, checkDeal, dealCredits, dealLiveAt, offLabel, postsFor, PostForm, seedPosts, unitOff } from "./posts";
import { makeStatement, statementNet } from "./statements";

const NOW = Date.parse("2026-12-13T10:00:00Z");
const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString();

function order(id: string, rooferId: string, placed: number, lines: Order["lines"], o: Partial<Order> = {}): Order {
  const at = iso(placed);
  return {
    id, supplierId: "s1", rooferId, placedBy: "u", channel: "app", jobRef: `J-${id}`, siteAddress: "1 High St", fulfilment: "delivery",
    neededBy: at.slice(0, 10), window: "am", notes: "", status: "delivered", lines, createdAt: at, updatedAt: at, events: [{ at, kind: "delivered", by: "Rab" }], ...o,
  } as Order;
}

function db(orders: Order[] = [], posts: Post[] = []): Db {
  return {
    version: 1, rev: 1, seededAt: "", movements: [], purchaseOrders: [], notifications: [], workers: [], timesheets: [], invoices: [], hires: [], leftovers: [], messages: [],
    legalAcceptances: [], dataRequests: [], homeowners: [], serviceRequests: [], heldOrders: [], moneyChecks: [], conversations: [], loginCodes: [], reminderTicks: [],
    vehicles: [], vanServices: [], fines: [], expenses: [], outsideSuppliers: [], outsideOrders: [], statements: [], applicants: [], posts, customers: [], jobs: [],
    orgs: [
      { id: "s1", kind: "supplier", name: "Healeys Roofing Supplies", short: "Healeys", town: "Dumfries", phone: "", color: "#000" },
      { id: "s2", kind: "supplier", name: "Nithside Roofing Supplies (demo)", short: "Nithside", town: "Dumfries", phone: "", color: "#000" },
      { id: "r1", kind: "roofer", name: "Cairn Campbell", short: "Cairn Campbell", town: "Dumfries", phone: "", color: "#000" },
      { id: "r2", kind: "roofer", name: "Annan Roofing", short: "AR", town: "Annan", phone: "", color: "#000" },
      { id: "p", kind: "platform", name: "D&G Roof Network", short: "D&G Roof Network", town: "Dumfries", phone: "", color: "#000" },
    ],
    users: [{ id: "m", orgId: "p", name: "Mark", role: "platform" }, { id: "h", orgId: "s1", name: "Chris", role: "manager" }],
    products: [
      { sku: "RIDGE", supplierId: "s1", name: "Half-round ridge", category: "Ridge & verge", unit: "ridge", price: 6.2, location: "B3", minLevel: 0, leadDays: 7, restockPack: 20, vendor: "Marley", active: true },
      { sku: "KIT", supplierId: "s1", name: "Dry ridge kit", category: "Ridge & verge", unit: "kit", price: 58, location: "C1", minLevel: 0, leadDays: 7, restockPack: 5, vendor: "Marley", active: true },
      { sku: "SL", supplierId: "s1", name: "Welsh slate", category: "Slates & tiles", unit: "slate", price: 2.5, location: "A1", minLevel: 0, leadDays: 5, restockPack: 100, vendor: "x", active: true },
      { sku: "RIDGE", supplierId: "s2", name: "Half-round ridge", category: "Ridge & verge", unit: "ridge", price: 6.4, location: "B3", minLevel: 0, leadDays: 7, restockPack: 20, vendor: "Marley", active: true },
    ],
    orders, counters: { order: 1, po: 1, id: 1 },
  } as unknown as Db;
}

const deal = (id: string, o: Partial<Post> & { deal?: Post["deal"] } = {}): Post => ({
  id, orgId: "s1", by: "h", byName: "Chris", kind: "deal", title: "10% off ridge", body: "", createdAt: iso(NOW - 5 * DAY), useful: [],
  deal: { skus: ["RIDGE", "KIT"], off: { kind: "percent", value: 10 }, endsOn: "2026-12-20" }, ...o,
});
const form = (o: Record<string, unknown>) => PostForm.parse({ kind: "deal", title: "Ridge deal", skus: ["RIDGE"], offKind: "percent", offValue: 10, endsOn: "2026-12-20", ...o });

describe("posting a deal", () => {
  it("accepts a fair deal on the supplier's own products", () => {
    expect(checkDeal(db(), "s1", form({}), NOW)).toEqual({ skus: ["RIDGE"], off: { kind: "percent", value: 10 }, endsOn: "2026-12-20" });
    expect(checkDeal(db(), "s1", form({ offKind: "price", offValue: 5.5 }), NOW)).toMatchObject({ off: { kind: "price", value: 5.5 } });
    expect(checkDeal(db(), "s1", form({ offKind: "none", title: "Free delivery" }), NOW)).toMatchObject({ off: { kind: "none" } });
  });
  it("turns away deals that don't add up", () => {
    expect(checkDeal(db(), "s1", form({ skus: [] }), NOW)).toMatch(/at least one/);
    expect(checkDeal(db(), "s2", form({ skus: ["KIT"] }), NOW)).toMatch(/isn't in your catalogue/); // Nithside doesn't sell KIT
    expect(checkDeal(db(), "s1", form({ endsOn: "2026-12-12" }), NOW)).toMatch(/past/);
    expect(checkDeal(db(), "s1", form({ endsOn: "2027-04-01" }), NOW)).toMatch(/90 days/);
    expect(checkDeal(db(), "s1", form({ offValue: 80 }), NOW)).toMatch(/between 1% and 75%/);
    expect(checkDeal(db(), "s1", form({ offKind: "price", offValue: 6.2 }), NOW)).toMatch(/below the usual £6.20 per ridge/);
    expect(checkDeal(db(), "s1", form({ offKind: "price", offValue: 5, skus: ["RIDGE", "KIT"] }), NOW)).toMatch(/one product/);
    expect(PostForm.safeParse({ kind: "news", title: "Hi there", link: "http://example.com" }).success).toBe(false); // https only
  });
  it("labels and works out the saving per unit", () => {
    const d = deal("d1").deal!;
    expect(offLabel(d)).toBe("10% off");
    expect(unitOff(d, 6.2)).toBe(0.62);
    expect(unitOff({ ...d, off: { kind: "price", value: 5.5 } }, 6.2)).toBe(0.7);
    expect(offLabel({ ...d, off: { kind: "price", value: 5.5 } }, [{ unit: "ridge" }])).toBe("£5.50 per ridge");
  });
});

describe("deal credits on the monthly statement", () => {
  it("credits what actually left the yard on orders placed while the deal ran", () => {
    const d = db([
      order("o1", "r1", NOW - 3 * DAY, [{ sku: "RIDGE", qty: 100, picked: 90 }, { sku: "SL", qty: 500 }]), // 90 ridges went: 90 × £0.62
      order("o2", "r1", NOW - 10 * DAY, [{ sku: "RIDGE", qty: 50 }]), // before the deal started
      order("o3", "r1", NOW - 2 * DAY, [{ sku: "SL", qty: 20, sub: { sku: "KIT", qty: 2, status: "approved" } }]), // substitute is on the deal
    ], [deal("d1")]);
    expect(dealCredits(d, d.orders[0])).toEqual([{ postId: "d1", title: "10% off ridge", sku: "RIDGE", name: "Half-round ridge", unit: "ridge", qty: 90, each: 0.62, amount: 55.8 }]);
    expect(dealCredits(d, d.orders[1])).toEqual([]);
    expect(dealCredits(d, d.orders[2]).map((c) => [c.sku, c.amount])).toEqual([["KIT", 11.6]]);
  });

  it("stops at the last day, when ended early, or taken down, but keeps orders already placed", () => {
    const ended = deal("d1", { deal: { skus: ["RIDGE"], off: { kind: "percent", value: 10 }, endsOn: "2026-12-20", endedAt: iso(NOW - DAY) } });
    expect(dealLiveAt(ended, NOW - 2 * DAY)).toBe(true);
    expect(dealLiveAt(ended, NOW)).toBe(false);
    expect(dealLiveAt(deal("d2"), Date.parse("2026-12-20T23:30:00Z"))).toBe(true); // the whole of the last day (UK time)
    expect(dealLiveAt(deal("d2"), Date.parse("2026-12-21T00:30:00Z"))).toBe(false);
    const gone = deal("d3", { removed: { at: iso(NOW - DAY), by: "Chris" } });
    const d = db([order("o1", "r1", NOW - 2 * DAY, [{ sku: "RIDGE", qty: 10 }]), order("o2", "r1", NOW, [{ sku: "RIDGE", qty: 10 }])], [gone]);
    expect(dealCredits(d, d.orders[0]).length).toBe(1);
    expect(dealCredits(d, d.orders[1]).length).toBe(0);
  });

  it("uses the better deal when two cover the same product, and only that supplier's deals", () => {
    const better = deal("d2", { title: "Ridge £5", deal: { skus: ["RIDGE"], off: { kind: "price", value: 5 }, endsOn: "2026-12-20" } });
    const other = deal("d3", { orgId: "s2" });
    const d = db([order("o1", "r1", NOW - DAY, [{ sku: "RIDGE", qty: 10 }])], [deal("d1"), better, other]);
    expect(dealCredits(d, d.orders[0]).map((c) => [c.postId, c.amount])).toEqual([["d2", 12]]);
  });

  it("puts each saving on the statement as its own credit line", () => {
    const d = db([order("o1", "r1", Date.parse("2026-11-20T10:00:00Z"), [{ sku: "RIDGE", qty: 100 }])], [deal("d1", { createdAt: "2026-11-15T09:00:00Z" })]);
    const st = makeStatement(d, "s1", "r1", "2026-11", "st1", iso(NOW))!;
    expect(st.adjustments).toEqual([{ desc: "Deal: 10% off ridge · 100 × Half-round ridge (order o1)", amount: -62 }]);
    expect(statementNet(st)).toBe(558); // £620 of ridges less £62
  });
});

describe("who sees what", () => {
  const news = (id: string, orgId: string, o: Partial<Post> = {}): Post => ({ id, orgId, by: "x", byName: "x", kind: "news", title: "News", body: "", createdAt: iso(NOW - DAY), useful: [], ...o });
  it("roofers see live deals; a supplier sees only its own; news is for everyone; taken-down posts are gone", () => {
    const d = db([], [
      deal("d1"), deal("d2", { orgId: "s2" }),
      deal("old", { deal: { skus: ["RIDGE"], off: { kind: "percent", value: 5 }, endsOn: "2026-12-01" } }),
      news("n1", "r1"), news("n2", "p"), news("n3", "r2", { removed: { at: iso(NOW), by: "Mark" } }), news("n4", "r2", { createdAt: iso(NOW - 200 * DAY) }),
    ]);
    const ids = (viewer: string, only?: "deal" | "news") => postsFor(d, d.orgs.find((o) => o.id === viewer)!, NOW, only).map((p) => p.id).sort();
    expect(ids("r1")).toEqual(["d1", "d2", "n1", "n2"]);
    expect(ids("s1")).toEqual(["d1", "n1", "n2", "old"]); // its own ended deal for a while, never a rival's
    expect(ids("s2", "deal")).toEqual(["d2"]);
    expect(ids("p", "deal")).toEqual(["d1", "d2", "old"]);
  });

  it("a new deal is announced to the supplier's customers; the network's news to every company", () => {
    const d = db([order("o1", "r1", NOW - 30 * DAY, [{ sku: "SL", qty: 1 }])]);
    expect(announcePost(d, deal("d1"), iso(NOW))).toBe(1);
    expect(d.notifications[0]).toMatchObject({ orgId: "r1", href: "/r/feed?tab=deals#d1" });
    expect(d.notifications[0].text).toContain("Healeys deal: 10% off ridge. Last day Sun 20 Dec.");
    expect(announcePost(d, news("n1", "p", { title: "Welcome" }), iso(NOW))).toBe(4);
    expect(d.notifications.filter((n) => n.text.includes("Welcome")).map((n) => n.href).sort()).toEqual(["/r/feed?tab=news#n1", "/r/feed?tab=news#n1", "/s/feed?tab=news#n1", "/s/feed?tab=news#n1"]);
    expect(announcePost(d, news("n2", "r1"), iso(NOW))).toBe(0); // a roofer's news just sits on the feed
  });
});

describe("demo posts", () => {
  it("seeds network news, sample deals on real catalogue products, and nothing unlabelled from a company", () => {
    const d = db();
    seedPosts(d, NOW);
    const deals = d.posts.filter((p) => p.kind === "deal");
    expect(deals.length).toBeGreaterThanOrEqual(1);
    for (const p of deals) for (const sku of p.deal!.skus) expect(d.products.some((x) => x.supplierId === p.orgId && x.sku === sku)).toBe(true);
    expect(d.posts.filter((p) => p.orgId !== "p").every((p) => p.sample)).toBe(true);
    expect(d.posts.some((p) => p.orgId === "p" && p.kind === "news")).toBe(true);
  });
});
