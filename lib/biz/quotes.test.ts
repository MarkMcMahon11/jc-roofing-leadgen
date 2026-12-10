import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import { addDaysUK, checkQuote, compareQuotes, exVat } from "./quotes";
import { awaitingAnswer } from "./marketplace";
import type { ServiceRequest } from "../types";

const NOW = Date.parse("2026-10-17T10:00:00Z");
const good = { price: 4850, vatIncluded: true, includes: "Strip and re-slate the front elevation", startBy: "2026-10-26", days: 4, guaranteeYears: 10, validDays: 30 };

describe("checking a roofer's quote", () => {
  it("accepts a sensible quote and sets the expiry", () => {
    const r = checkQuote(good, NOW);
    expect("quote" in r && r.quote.validUntil).toBe("2026-11-16");
  });
  it("rejects silly prices, past start dates and empty descriptions", () => {
    expect("error" in checkQuote({ ...good, price: 10 }, NOW)).toBe(true);
    expect("error" in checkQuote({ ...good, startBy: "2026-10-01" }, NOW)).toBe(true);
    expect("error" in checkQuote({ ...good, includes: "roof" }, NOW)).toBe(true);
    expect("error" in checkQuote({ ...good, days: 0 }, NOW)).toBe(true);
  });
  it("works out the price ex VAT for the roofer's books", () => {
    expect(exVat({ price: 1200, vatIncluded: true })).toBe(1000);
    expect(exVat({ price: 1200, vatIncluded: false })).toBe(1200);
    expect(exVat({ price: 65.07, vatIncluded: true })).toBe(54.23); // half a penny rounds up
  });
  it("counts validity in calendar days across the clock change", () => {
    const r = checkQuote({ ...good, startBy: "2026-10-20", validDays: 14 }, Date.parse("2026-10-17T23:30:00Z")); // 00:30 BST on the 18th
    expect("quote" in r && r.quote.validUntil).toBe("2026-11-01");
    expect(addDaysUK("2027-03-25", 14)).toBe("2027-04-08");
  });
  it("needs the guarantee filled in (0 is fine, blank isn't)", () => {
    expect("error" in checkQuote({ ...good, guaranteeYears: "" as unknown as number }, NOW)).toBe(true);
    expect("quote" in checkQuote({ ...good, guaranteeYears: 0 }, NOW)).toBe(true);
  });
});

describe("comparing quotes", () => {
  const db = seedDb(NOW);
  const roofers = db.orgs.filter((o) => o.kind === "roofer").slice(0, 3);
  const q = (price: number, startBy: string, days: number, guaranteeYears: number, validUntil = "2026-11-30") => ({ price, vatIncluded: true, includes: "Full re-slate", startBy, days, guaranteeYears, validUntil, at: "2026-10-17T09:00:00Z", by: "u" });
  const req: ServiceRequest = {
    id: "sr-q", token: "t", homeownerId: "h", kind: "quote", jobType: "reslate", town: "Dumfries", address: "1 A St", description: "", createdAt: "2026-10-16T09:00:00Z", status: "accepted", timeline: [],
    offers: [
      { rooferId: roofers[0].id, status: "accepted", quote: q(5000, "2026-11-02", 4, 10) },
      { rooferId: roofers[1].id, status: "accepted", quote: q(4200, "2026-11-09", 5, 5) },
      { rooferId: roofers[2].id, status: "sent" },
    ],
  };
  it("highlights the best on each measure without choosing for them, and lists who hasn't quoted", () => {
    const { cards, waiting } = compareQuotes(db, req, NOW);
    expect(cards.map((c) => c.quote.price)).toEqual([4200, 5000]);
    expect(cards[0].tags).toContain("Lowest price");
    expect(cards[1].tags).toEqual(expect.arrayContaining(["Soonest start", "Longest guarantee", "Quickest job"]));
    expect(waiting).toEqual([roofers[2].short]);
  });
  it("doesn't highlight expired quotes", () => {
    const old = { ...req, offers: [req.offers[0], { ...req.offers[1], quote: q(4200, "2026-11-09", 5, 5, "2026-10-10") }] };
    const { cards } = compareQuotes(db, old, NOW);
    expect(cards.find((c) => c.quote.price === 4200)!.live).toBe(false);
    expect(cards.every((c) => c.tags.length === 0)).toBe(true);
  });
  it("keeps a quote request open to the other roofers after one quotes, and closes it once the homeowner chooses", () => {
    expect(awaitingAnswer(req, NOW)).toBe(true);
    expect(awaitingAnswer({ ...req, chosenAt: "2026-10-17T09:30:00Z" }, NOW)).toBe(false);
    expect(awaitingAnswer({ ...req, kind: "emergency", status: "accepted" }, NOW)).toBe(false);
    expect(awaitingAnswer(req, NOW + 8 * 86_400_000)).toBe(false);
  });
});
