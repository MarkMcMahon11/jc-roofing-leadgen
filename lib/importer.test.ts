import { describe, expect, it } from "vitest";
import { buildPreview, guessMapping, parseDelimited, tableToItems } from "./importer";
import type { Product } from "./types";

const P = (sku: string, name: string): Product => ({ sku, supplierId: "s", name, category: "c", unit: "u", price: 1, location: "", minLevel: 0, leadDays: 7, restockPack: 1, vendor: "v", active: true });

describe("importer", () => {
  it("reads a messy pasted sheet: title rows, quotes, £ and commas", () => {
    const t = parseDelimited(`Healeys stock 2026\n\nItem Code,Description,Qty on hand,Price £,Bay\nSL-1,"Spanish slate 500x250, heavy","1,200",£1.15,A1\n,Lead code 4 150mm,12,38,Lead cage\nTotal,,1212,,`);
    const g = guessMapping(t);
    expect(g.mapping).toMatchObject({ code: 0, name: 1, qty: 2, price: 3, location: 4 });
    const items = tableToItems(t, g.headerRow, g.mapping);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ code: "SL-1", name: "Spanish slate 500x250, heavy", qty: 1200, price: 1.15, location: "A1" });
  });
  it("tab-separated paste from Excel", () => {
    const t = parseDelimited("Name\tStock\nBatten 25x50\t400\n");
    const g = guessMapping(t);
    expect(tableToItems(t, g.headerRow, g.mapping)[0]).toMatchObject({ name: "Batten 25x50", qty: 400 });
  });
  it("every row ends with a unique code; matches existing by code or name; merges duplicates", () => {
    const existing = [P("SL-SP-5025", "Spanish slate 500×250"), P("LD-0001", "Lead code 5")];
    const rows = buildPreview([
      { code: "sl-sp-5025", name: "whatever", qty: 10 },
      { name: "Lead code 5", qty: 3 },
      { code: "LD-0001", name: "Lead flashing new", qty: 1 },
      { name: "Copper nails 38mm", qty: 5 },
      { name: "Copper nails 38mm", qty: 2 },
      { name: "Mystery thing" },
    ], existing);
    expect(rows[0]).toMatchObject({ action: "update", finalCode: "SL-SP-5025" });
    expect(rows[1]).toMatchObject({ action: "update", finalCode: "LD-0001" });
    expect(rows.find((r) => r.name === "Copper nails 38mm")).toMatchObject({ action: "new", qty: 7 });
    const codes = rows.map((r) => r.finalCode);
    expect(new Set(codes).size).toBe(codes.length);
    expect(rows.find((r) => r.name === "Copper nails 38mm")!.finalCode).toMatch(/^NL-\d{4}$/);
  });
});
