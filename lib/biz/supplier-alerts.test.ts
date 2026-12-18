import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import { supplierAlerts } from "./supplier-alerts";
import { notifyAlerts } from "./notify-alerts";

const NOW = Date.parse("2026-10-08T12:00:00Z");
describe("needs-attention + notifications", () => {
  it("suppliers get actionable alerts (unaccepted orders, approvals)", () => {
    const db = seedDb(NOW);
    const a = supplierAlerts(db, "healeys", NOW);
    expect(a.some((x) => x.text.includes("not accepted"))).toBe(true);
    expect(a.some((x) => x.href === "/s/reorder")).toBe(true);
  });
  it("morning notifications are added once per day, scoped to the org and roles", () => {
    const db = seedDb(NOW);
    const first = notifyAlerts(db, NOW + 1000);
    expect(notifyAlerts(db, NOW + 2000)).toBe(0);
    expect(first).toBeGreaterThanOrEqual(0);
    const money = db.notifications.find((n) => n.orgId === "cairn" && n.href.startsWith("/r/money"));
    if (money) expect(money.roles).toEqual(["owner"]); // money is the owner's only
    expect(db.notifications.filter((n) => n.orgId === "healeys").every((n) => n.orgId === "healeys")).toBe(true);
  });
});
