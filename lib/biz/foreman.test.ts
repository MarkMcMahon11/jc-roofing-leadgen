import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { seedDb } from "../seed";
import { foremanAnswer, foremanFacts, foremanSuggestions } from "./foreman";
import type { Db } from "../types";

const NOW = Date.parse("2026-12-09T11:00:00Z");
const me = (db: Db, id: string) => {
  const user = db.users.find((u) => u.id === id)!;
  return { user, org: db.orgs.find((o) => o.id === user.orgId)! };
};
const ask = (db: Db, id: string, q: string) => { const { user, org } = me(db, id); return foremanAnswer(db, org, user, q, NOW); };

describe("Ask Foreman", () => {
  for (const compact of [true, false]) {
    const db = seedDb(NOW, { compact });
    it(`answers every starter question it offers, for every role (${compact ? "Demo 1" : "Demo 2"})`, () => {
      for (const id of ["h-manager", "h-counter", "h-yard", "h-driver", "cairn-owner", "cairn-office", "cairn-crew"]) {
        const { user, org } = me(db, id);
        for (const s of foremanSuggestions(org, user)) {
          const a = foremanAnswer(db, org, user, s, NOW);
          expect(a, `${id}: "${s}"`).not.toBeNull();
          expect(a!.text.length).toBeGreaterThan(10);
        }
      }
    });
  }

  const db = seedDb(NOW, { compact: true });

  it("gives the supplier manager sales with a figure and daily bars", () => {
    const a = ask(db, "h-manager", "How much have we sold this week?")!;
    expect(a.text).toMatch(/£/);
    expect(a.figure?.value).toMatch(/^£/);
    expect(a.bars).toHaveLength(7);
  });

  it("never shows money to staff who don't see money elsewhere", () => {
    for (const [id, q] of [["h-yard", "How much have we sold this week?"], ["h-counter", "Who's our biggest customer?"], ["cairn-crew", "Who owes us money?"], ["cairn-office", "What did we book this month?"]]) {
      const a = ask(db, id, q)!;
      expect(a.text, `${id}: ${q}`).not.toMatch(/£/);
      expect(a.figure).toBeUndefined();
    }
    for (const id of ["h-yard", "cairn-crew"]) {
      const { user, org } = me(db, id);
      const facts = JSON.stringify(foremanFacts(db, org, user, NOW));
      expect(facts).not.toMatch(/"sales"|pricePerUnit|invoicesUnpaid|"value"/);
    }
  });

  it("knows the yard: low stock, a named item, the team and the order queue", () => {
    expect(ask(db, "h-yard", "What's running low?")!.text).toMatch(/low/);
    expect(ask(db, "h-yard", "How many Welsh slates do we have?")!.text).toMatch(/Welsh slate/);
    expect(ask(db, "h-manager", "Who's on what?")!.text).toMatch(/Leroy/);
    expect(ask(db, "h-manager", "Which orders are waiting?")!.bars).toHaveLength(5);
    expect(ask(db, "h-manager", "Who is our biggest customer?")!.text).toMatch(/Cairn Campbell/);
  });

  it("knows the roofer's business: enquiries, quotes, money owed, materials", () => {
    expect(ask(db, "cairn-owner", "Any new enquiries?")!.text).toMatch(/Fiona Maxwell/);
    expect(ask(db, "cairn-owner", "How many quotes are out?")!.text).toMatch(/quote/);
    expect(ask(db, "cairn-owner", "Who owes us money?")!.text).toMatch(/£|Nobody owes/);
    expect(ask(db, "cairn-owner", "What materials are on the way?")!.text).toMatch(/on the way/);
  });

  it("says nothing it doesn't know (so the question can go to the AI or the fallback)", () => {
    expect(ask(db, "h-manager", "What's the capital of France?")).toBeNull();
    expect(ask(db, "cairn-owner", "Tell me a joke")).toBeNull();
  });
});
