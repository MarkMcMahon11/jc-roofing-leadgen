import { describe, expect, it } from "vitest";
import { renamedFromJc } from "./rename-jc";
import type { Db } from "./types";

// Only the parts of a saved document that the rename touches
const old = () => ({
  orgs: [
    { id: "healeys", kind: "supplier", name: "Healeys Roofing Supplies", short: "Healeys", town: "Dumfries", phone: "", color: "#1d4fa0" },
    { id: "jc", kind: "roofer", name: "JC Roofing", short: "JC Roofing", town: "Dumfries", phone: "07808 528293", color: "#b11017",
      logo: { src: "/brands/jc-roofing.png", aspect: 2.6, plate: "light", scale: 1, updatedAt: "2026-12-10T09:00:00.000Z", by: "JC Roofing" } },
  ],
  users: [{ id: "jc-owner", orgId: "jc", name: "JC Roofing owner", role: "owner" }],
  jobs: [{ id: "j1", rooferId: "jc", ref: "JC-512", title: "Re-slate" }],
  conversations: [{ id: "cv_1", a: { kind: "org", id: "jc" }, seen: { "org:jc": "2026-12-01" }, messages: [{ name: "JC Roofing office", text: "Hi Josh, the JC-512 re-slate", by: "jc-office" }] }],
  notifications: [{ id: "n1", orgId: "jc", text: "Quote page: /quote/jc", href: "/quote/jc" }],
  vehicles: [{ id: "v_jc1", rooferId: "jc", reg: "SN70 XKR" }],
}) as unknown as Db;

describe("JC Roofing → Cairn Campbell (saved demo data)", () => {
  it("renames the company, its people, its jobs and its links", () => {
    const d = renamedFromJc(old());
    const c = d.orgs.find((o) => o.id === "cairn")!;
    expect(d.orgs.some((o) => o.id === "jc")).toBe(false);
    expect(c).toMatchObject({ name: "Cairn Campbell", short: "Cairn Campbell", code: "CC", phone: "" });
    expect(c.logo).toBeUndefined(); // JC's logo is gone; the store adds Cairn's
    expect(d.users[0]).toMatchObject({ id: "cairn-owner", orgId: "cairn", name: "Cairn Campbell owner" });
    expect(d.jobs[0]).toMatchObject({ rooferId: "cairn", ref: "CC-512" });
    const cv = d.conversations[0];
    expect(cv.a).toEqual({ kind: "org", id: "cairn" });
    expect(Object.keys(cv.seen)).toEqual(["org:cairn"]);
    expect(cv.messages[0]).toMatchObject({ name: "Cairn Campbell office", text: "Hi Josh, the CC-512 re-slate", by: "cairn-office" });
    expect(d.notifications[0]).toMatchObject({ orgId: "cairn", text: "Quote page: /quote/cairn", href: "/quote/cairn" });
    expect(d.vehicles[0]).toMatchObject({ id: "v_jc1", rooferId: "cairn", reg: "SN70 XKR" }); // internal ids and plates untouched
    expect(JSON.stringify(d)).not.toMatch(/JC Roofing|07808 528293|jc-roofing\.png/);
  });

  it("leaves data that's already renamed (or never had JC) alone", () => {
    const once = renamedFromJc(old());
    expect(renamedFromJc(once)).toBe(once);
  });
});
