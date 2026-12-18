import { describe, expect, it } from "vitest";
import { defaultQuotePage, earliestStart, inArea, inspectionDays, jobTypeFor, londonTime, pageOf, parsePageQuote, parseQuotePageSettings, priceRange, ROOF_M2, slotProblem, takenSlots, type PageQuoteInput } from "./quotepage";

const page = defaultQuotePage(true);
const base: PageQuoteInput = { name: "Fiona Maxwell", phone: "07700900123", email: "fiona@example.com", address: "12 Annan Road", postcode: "DG1 3QX", town: "Dumfries", propertyType: "semi", homeAge: "1919-1960", listed: "no", urgency: "3-months", service: "roof", material: "natural-slate", colour: "Blue-grey" };

describe("instant price (the quote page's rules)", () => {
  it("new roof: area × rate, −10%/+20%, rounded", () => {
    expect(priceRange(base, page, 85)).toEqual({ low: 12600, high: 16800, basis: "about 85 m² (estimated)" }); // 85 × 165 = 14,025
  });
  it("older tenements and listed homes cost more; small roofs hit the minimum job", () => {
    const plain = priceRange(base, page, 90)!;
    const old = priceRange({ ...base, propertyType: "tenement", homeAge: "pre-1919", listed: "yes" }, page, 90)!;
    expect(old.low).toBeGreaterThan(plain.low * 1.4);
    expect(priceRange(base, page, 5)!.low).toBe(1400); // £1,500 minimum × 0.9
  });
  it("every service has a price except 'something else'", () => {
    for (const [service, extra] of [["repair", { repairIssue: "leak" }], ["flat", { flatSize: "medium" }], ["gutters", { gutterWork: "replace-fascia" }], ["chimney", { chimneys: "2", chimneyScope: "full" }], ["solar", { solarSize: "4" }]] as const) {
      const r = priceRange({ ...base, service, ...extra }, page, ROOF_M2.semi)!;
      expect(r.low).toBeGreaterThan(0);
      expect(r.high).toBeGreaterThan(r.low);
    }
    expect(priceRange({ ...base, service: "other", notes: "Dormer window leaking" }, page, 85)).toBeNull();
  });
  it("area check by postcode letters; job type from the material", () => {
    expect(inArea("DG1 3QX", ["DG"])).toBe(true);
    expect(inArea("CA1 1AA", ["DG"])).toBe(false);
    expect(jobTypeFor({ service: "roof", material: "clay-tile" }, page)).toBe("retile");
    expect(jobTypeFor({ service: "roof", material: "welsh-slate" }, page)).toBe("reslate");
    expect(jobTypeFor({ service: "solar" }, page)).toBe("solar");
  });
  it("earliest start: the backlog, but never before the crew is free", () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    expect(earliestStart("roof", page, "2026-12-11", now)).toBe("2027-02-04"); // 8 weeks
    expect(earliestStart("repair", page, "2026-12-11", now)).toBe("2026-12-31"); // 3 weeks
    expect(earliestStart("repair", page, "2027-03-01", now)).toBe("2027-03-01");
  });
});

describe("checking what the customer sent", () => {
  it("accepts a good answer and keeps only known fields", () => {
    const r = parsePageQuote({ ...base, phone: "+44 7700 900123", postcode: "dg13qx", consent: true, isAdmin: true }, page);
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.value.phone).toBe("07700900123"); expect(r.value.postcode).toBe("DG1 3QX"); expect("isAdmin" in r.value).toBe(false); }
  });
  it("names the field that's wrong", () => {
    const bad = (x: object) => { const r = parsePageQuote({ ...base, consent: true, ...x }, page); return r.ok ? "" : r.field; };
    expect(bad({ postcode: "nope" })).toBe("postcode");
    expect(bad({ town: "Paris" })).toBe("town");
    expect(bad({ material: "gold" })).toBe("material");
    expect(bad({ phone: "123" })).toBe("phone");
    expect(bad({ consent: false })).toBe("consent");
    expect(bad({ service: "chimney" })).toBe("chimneys");
  });
  it("strips control characters so nothing can add lines to a text", () => {
    const r = parsePageQuote({ ...base, consent: true, name: "Fiona\nMaxwell X" }, page);
    expect(r.ok && r.value.name).toBe("Fiona Maxwell X");
  });
  it("settings: prices must be set, areas are postcode letters", () => {
    const ok = parseQuotePageSettings({ on: true, areas: ["dg", "CA", "bad1"], weeksBacklog: 6, quickJobWeeks: 2, minJobValue: 2000, prices: page.prices, rates: { "natural-slate": 170 } }, page);
    expect(ok.ok && ok.value.areas).toEqual(["DG", "CA"]);
    expect(ok.ok && ok.value.materials.find((m) => m.id === "natural-slate")!.ratePerM2).toBe(170);
    expect(parseQuotePageSettings({ ...page, areas: [], prices: page.prices }, page).ok).toBe(false);
    expect(parseQuotePageSettings({ ...page, areas: ["DG"], prices: { ...page.prices, repairMin: 0 } }, page).ok).toBe(false);
  });
});

describe("free inspection slots", () => {
  const now = Date.parse("2026-12-10T12:00:00Z"); // Thursday
  it("weekdays only, starting two days out", () => {
    const days = inspectionDays(now);
    expect(days).toHaveLength(8);
    expect(days[0]).toBe("2026-12-14"); // Sat 12th → Mon 14th
    expect(days.every((d) => ![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()))).toBe(true);
  });
  it("UK time, summer and winter", () => {
    expect(new Date(londonTime("2026-12-14", "09:00")).toISOString()).toBe("2026-12-14T09:00:00.000Z");
    expect(new Date(londonTime("2027-07-14", "09:00")).toISOString()).toBe("2027-07-14T08:00:00.000Z");
  });
  it("refuses weekends, odd times, too soon and too far", () => {
    expect(slotProblem("2026-12-14", "09:00", now)).toBeNull();
    expect(slotProblem("2026-12-12", "09:00", now)).toMatch(/weekday/);
    expect(slotProblem("2026-12-14", "08:15", now)).toMatch(/time/);
    expect(slotProblem("2026-12-10", "13:00", now)).toMatch(/too soon/);
    expect(slotProblem("2027-06-01", "09:00", now)).toMatch(/three months/);
  });
});

describe("roofer's page settings and diary", () => {
  it("a roofer who never opened the settings starts from the starting prices, switched off", () => {
    expect(pageOf({}).on).toBe(false);
    expect(pageOf({}).prices.repairMin).toBe(180);
    expect(pageOf({ quotePage: { ...page, minJobValue: 2000 } }).minJobValue).toBe(2000);
  });
  it("greys out only this roofer's future booked inspections", () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    const reqs = [
      { status: "accepted", offers: [{ rooferId: "cairn", status: "accepted", visitAt: "2026-12-14T09:00:00.000Z" }] },
      { status: "accepted", offers: [{ rooferId: "other", status: "accepted", visitAt: "2026-12-14T10:30:00.000Z" }] },
      { status: "cancelled", offers: [{ rooferId: "cairn", status: "accepted", visitAt: "2026-12-15T09:00:00.000Z" }] },
      { status: "accepted", offers: [{ rooferId: "cairn", status: "accepted", visitAt: "2026-12-01T09:00:00.000Z" }] },
      { status: "open", offers: [{ rooferId: "cairn", status: "sent" }] },
    ];
    expect(takenSlots(reqs, "cairn", now)).toEqual(["2026-12-14T09:00:00.000Z"]);
  });
});
