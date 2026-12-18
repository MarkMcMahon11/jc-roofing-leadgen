import { describe, expect, it } from "vitest";
import type { Db, Order } from "../types";
import {
  automateStatements, claimPaid, makeStatement, makeStatements, periodEnd, periodLabel, prevPeriod, sendStatement,
  statementState, statementTotal, statementTotals, statementVat, unbilled,
} from "./statements";

const NOW = Date.parse("2026-12-13T10:00:00Z");
const DAY = 86_400_000;

function order(id: string, rooferId: string, shipped: string, lines: Order["lines"], o: Partial<Order> = {}): Order {
  return {
    id, supplierId: "s1", rooferId, placedBy: "u", channel: "app", jobRef: `J-${id}`, siteAddress: "1 High St", fulfilment: "delivery",
    neededBy: shipped.slice(0, 10), window: "am", notes: "", status: "delivered", lines, createdAt: shipped, updatedAt: shipped,
    events: [{ at: shipped, kind: "delivered", by: "Rab" }], ...o,
  } as Order;
}

function db(orders: Order[]): Db {
  return {
    version: 1, rev: 1, seededAt: "", movements: [], purchaseOrders: [], notifications: [], workers: [], timesheets: [], invoices: [], hires: [], leftovers: [], messages: [],
    legalAcceptances: [], dataRequests: [], homeowners: [], serviceRequests: [], heldOrders: [], moneyChecks: [], conversations: [], loginCodes: [], reminderTicks: [],
    vehicles: [], vanServices: [], fines: [], expenses: [], outsideSuppliers: [], outsideOrders: [], statements: [], applicants: [], posts: [], customers: [], jobs: [],
    orgs: [
      { id: "s1", kind: "supplier", name: "Healeys Roofing Supplies", short: "Healeys", town: "Dumfries", phone: "01387 000000", color: "#000", terms: 30 },
      { id: "r1", kind: "roofer", name: "Cairn Campbell", short: "Cairn Campbell", town: "Dumfries", phone: "07000 000001", color: "#000" },
      { id: "r2", kind: "roofer", name: "Solway Roofing (demo)", short: "SR", town: "Annan", phone: "", color: "#000" },
    ],
    users: [{ id: "u1", orgId: "r1", name: "Jamie", role: "owner", phone: "+447000000002" }, { id: "u2", orgId: "s1", name: "Chris", role: "manager" }],
    products: [
      { sku: "SL", supplierId: "s1", name: "Welsh slate 500x250", category: "Slate", unit: "slate", price: 2.5, location: "A1", minLevel: 0, leadDays: 5, restockPack: 100, vendor: "x" },
      { sku: "BAT", supplierId: "s1", name: "Treated batten 4.8m", category: "Timber", unit: "length", price: 4, location: "B1", minLevel: 0, leadDays: 5, restockPack: 10, vendor: "x" },
    ],
    orders,
    counters: { order: 1, po: 1, id: 1 },
  } as unknown as Db;
}

const nov = [
  order("o1", "r1", "2026-11-03T09:00:00Z", [{ sku: "SL", qty: 400 }, { sku: "BAT", qty: 10 }]), // £1,000 + £40
  order("o2", "r1", "2026-11-20T09:00:00Z", [{ sku: "SL", qty: 100, picked: 80 }]), // went out 20 short: bill 80 → £200
  order("o3", "r2", "2026-11-30T23:30:00Z", [{ sku: "BAT", qty: 5 }]), // 30 Nov 23:30 UTC is still 30 Nov in the UK
  order("o4", "r1", "2026-12-02T09:00:00Z", [{ sku: "SL", qty: 10 }]), // December: next month's statement
  order("o5", "r1", "2026-11-10T09:00:00Z", [{ sku: "SL", qty: 10 }], { status: "picking", events: [] }), // not out of the yard yet
];

describe("months", () => {
  it("works out last month, month ends and labels", () => {
    expect(prevPeriod(NOW)).toBe("2026-11");
    expect(prevPeriod(Date.parse("2027-01-05T10:00:00Z"))).toBe("2026-12");
    expect(prevPeriod(NOW, 2)).toBe("2026-10");
    expect(periodEnd("2026-11")).toBe("2026-11-30");
    expect(periodEnd("2028-02")).toBe("2028-02-29");
    expect(periodLabel("2026-11")).toBe("November 2026");
  });
});

describe("making statements", () => {
  it("bills only what left the yard in the month, at trade price, frozen", () => {
    const d = db(nov.map((o) => ({ ...o })));
    const st = makeStatement(d, "s1", "r1", "2026-11", "st1", new Date(NOW).toISOString())!;
    expect(st.orders.map((o) => o.orderId)).toEqual(["o1", "o2"]);
    expect(st.orders[1].items[0]).toMatchObject({ qty: 80, price: 2.5, amount: 200 });
    expect(statementTotal(st)).toBe(1488); // (1,040 + 200) × 1.2
    expect(statementVat(st)).toBe(248);
    d.products[0].price = 99; // a later price rise doesn't change a statement already made
    expect(statementTotal(st)).toBe(1488);
    expect(st.number).toBe("ST-1001");
  });

  it("never bills an order twice and makes one per roofing company", () => {
    const d = db(nov.map((o) => ({ ...o })));
    let n = 0;
    const made = makeStatements(d, "s1", "2026-11", new Date(NOW).toISOString(), () => `st${++n}`);
    expect(made.map((s) => s.rooferId).sort()).toEqual(["r1", "r2"]);
    expect(makeStatements(d, "s1", "2026-11", new Date(NOW).toISOString(), () => `st${++n}`)).toEqual([]);
    expect(made.map((s) => s.number)).toEqual(["ST-1001", "ST-1002"]);
  });

  it("holds back an order with an open problem until it's sorted", () => {
    const d = db([order("o1", "r1", "2026-11-03T09:00:00Z", [{ sku: "SL", qty: 4 }], { issue: { open: true, text: "2 broken", at: "2026-11-03T10:00:00Z" } })]);
    expect(unbilled(d, "s1", "2026-11").held.map((o) => o.id)).toEqual(["o1"]);
    expect(makeStatement(d, "s1", "r1", "2026-11", "st1", new Date(NOW).toISOString())).toBeNull();
    d.orders[0].issue!.open = false;
    expect(makeStatement(d, "s1", "r1", "2026-11", "st1", new Date(NOW).toISOString())?.orders).toHaveLength(1);
  });
});

describe("sending, paying and chasing", () => {
  it("sets the due date from the supplier's terms and tells the roofer by app and text", () => {
    const d = db(nov.map((o) => ({ ...o })));
    const st = makeStatement(d, "s1", "r1", "2026-11", "st1", "2026-12-01T08:00:00Z")!;
    expect(statementState(st, NOW).kind).toBe("draft");
    sendStatement(d, st, "2026-12-01T08:00:00Z");
    expect(st.dueAt).toBe("2026-12-31");
    expect(statementState(st, NOW)).toMatchObject({ kind: "due", days: 18 });
    expect(d.notifications[0]).toMatchObject({ orgId: "r1", href: "/r/statements/st1" });
    expect(d.messages[0]).toMatchObject({ channel: "sms", to: "+447000000002", orgId: "s1" });
  });

  it("drafts last month once on the 1st and chases each overdue stage once", () => {
    const d = db(nov.map((o) => ({ ...o })));
    const first = automateStatements(d, Date.parse("2026-12-01T06:00:00Z"));
    expect(first.drafted).toBe(2);
    expect(automateStatements(d, Date.parse("2026-12-02T06:00:00Z")).drafted).toBe(0); // only once a month
    expect(d.notifications.some((n) => n.orgId === "s1" && n.text.includes("ready to check and send"))).toBe(true);
    const st = d.statements.find((s) => s.rooferId === "r1")!;
    sendStatement(d, st, "2026-12-01T08:00:00Z"); // due 31 Dec
    const jan10 = Date.parse("2027-01-10T06:00:00Z"); // 10 days late
    expect(automateStatements(d, jan10).chased).toBe(1);
    expect(automateStatements(d, jan10).chased).toBe(0);
    expect(st.chases.map((c) => c.stage)).toEqual(["7"]);
    claimPaid(d, st, "Jamie", "Bank transfer", "2027-01-11T09:00:00Z"); // they say they've paid: no more reminders
    expect(statementState(st, jan10 + 10 * DAY).kind).toBe("claimed");
    expect(automateStatements(d, jan10 + 10 * DAY).chased).toBe(0);
  });

  it("adds up what's owed, overdue and still on account", () => {
    const d = db(nov.map((o) => ({ ...o })));
    const st = makeStatement(d, "s1", "r1", "2026-11", "st1", "2026-11-01T08:00:00Z")!;
    sendStatement(d, st, "2026-11-01T08:00:00Z"); // due 1 Dec: 12 days late on the 13th
    const t = statementTotals(d, "s1", NOW);
    expect(t).toMatchObject({ owed: 1488, owedCount: 1, overdue: 1488, overdueCount: 1, drafts: 0 });
    expect(t.onAccount).toBe(54); // r2's November order (£20) + December's o4 (£25), plus VAT
  });
});
