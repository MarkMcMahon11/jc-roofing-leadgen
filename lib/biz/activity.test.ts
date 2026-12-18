import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import { companyActivity } from "./activity";
import { seedFleet } from "./fleet";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const since = new Date(NOW - 30 * 86_400_000).toISOString();

describe("company activity log", () => {
  const db = { ...seedDb(NOW), vehicles: [], vanServices: [], fines: [], expenses: [] };
  seedFleet(db, "cairn", NOW);
  const cairn = db.orgs.find((o) => o.id === "cairn")!;
  it("is newest first, inside the window, and only this company's", () => {
    const rows = companyActivity(db, cairn, { since, owner: true });
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.every((r, i) => i === 0 || rows[i - 1].at >= r.at)).toBe(true);
    expect(rows.every((r) => r.at >= since)).toBe(true);
    const other = db.orgs.find((o) => o.kind === "roofer" && o.id !== "cairn")!;
    const theirs = new Set(db.orders.filter((o) => o.rooferId === other.id).map((o) => o.id));
    expect(rows.some((r) => [...theirs].some((id) => r.text.startsWith(`${id} `)))).toBe(false);
  });
  it("filters by kind and keeps money from the office", () => {
    expect(companyActivity(db, cairn, { since, owner: true, kind: "van" }).every((r) => r.kind === "van")).toBe(true);
    expect(companyActivity(db, cairn, { since, owner: true, kind: "van" }).length).toBeGreaterThan(0);
    expect(companyActivity(db, cairn, { since, owner: false }).some((r) => r.kind === "money")).toBe(false);
    expect(companyActivity(db, cairn, { since, owner: false, kind: "money" })).toEqual([]);
  });
});
