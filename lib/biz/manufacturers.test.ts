import { describe, expect, it } from "vitest";
import { inboundStage, lorryMinutes, manufacturerOf } from "./manufacturers";
import { seedDb } from "../seed";
import type { PurchaseOrder } from "../types";

const po = (p: Partial<PurchaseOrder>): PurchaseOrder => ({ id: "PO-1", supplierId: "s", vendor: "Marley", lines: [], status: "sent", createdAt: "2026-10-01", by: "u", ...p });

describe("manufacturers", () => {
  it("every product's vendor has a depot on file", () => {
    const db = seedDb(Date.parse("2026-10-09T09:00:00Z"));
    const missing = [...new Set(db.products.map((p) => p.vendor))].filter((v) => !manufacturerOf(v));
    expect(missing).toEqual([]);
  });
  it("stage follows the purchase order", () => {
    expect(inboundStage(po({ status: "draft" }))).toBe("draft");
    expect(inboundStage(po({}))).toBe("ordered");
    expect(inboundStage(po({ stage: "on_the_way" }))).toBe("on_the_way");
    expect(inboundStage(po({ status: "received", stage: "on_the_way" }))).toBe("arrived");
  });
  it("lorries are slower than cars and take their breaks", () => {
    expect(lorryMinutes(60)).toBe(72);
    expect(lorryMinutes(225)).toBe(270); // exactly 4.5 h — arrives before the break is due
    expect(lorryMinutes(250)).toBe(300 + 45); // 5 h driving → one 45-minute break
    expect(lorryMinutes(450)).toBe(540 + 45); // 9 h → still one break
  });
});
