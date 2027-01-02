import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import type { Db, User } from "../types";
import { approveJoin, askToJoin, JoinForm, type JoinInput } from "./join";
import { matchRoofers } from "./marketplace";
import { checkLiability, CompanyInput, expiryProblem, insuranceReminders, insured, liabilityState, operatorOf, protectionChecklist, updateLiability } from "./protections";

const NOW = Date.parse("2027-01-02T10:00:00Z");
const DAY = 86_400_000;
const mark = (db: Db) => db.users.find((u) => u.role === "platform") as User;
const cairnOwner = (db: Db) => db.users.find((u) => u.orgId === "cairn" && u.role === "owner") as User;
const org = (db: Db, id: string) => db.orgs.find((o) => o.id === id)!;
const env = { demoMode: true, texts: false, email: false };

describe("public liability insurance", () => {
  it("counts only when checked and in date", () => {
    const l = { insurer: "X", cover: 5, expires: "2027-06-30", updatedAt: "" };
    expect(liabilityState(undefined, NOW)).toBe("missing");
    expect(liabilityState(l, NOW)).toBe("unchecked");
    expect(liabilityState({ ...l, checkedAt: "x" }, NOW)).toBe("ok");
    expect(liabilityState({ ...l, checkedAt: "x", expires: "2027-01-20" }, NOW)).toBe("expiring");
    expect(liabilityState({ ...l, checkedAt: "x", expires: "2027-01-01" }, NOW)).toBe("expired");
    expect(expiryProblem("2027-01-02", NOW)).toMatch(/already ended/);
    expect(expiryProblem("2031-01-02", NOW)).toMatch(/Check the end date/);
  });

  it("a renewal waits for the system owner to see the new certificate; homeowners stop being matched until then", () => {
    const db = seedDb(NOW);
    const cairn = org(db, "cairn");
    expect(insured(cairn, NOW)).toBe(true); // sample insurance, already checked
    const before = matchRoofers(db, "Dumfries", "quote", NOW, 50).some((m) => m.rooferId === "cairn");
    expect(updateLiability(db, cairn, { insurer: "New Mutual", cover: 2, expires: "2028-01-01" }, cairnOwner(db), NOW)).toMatchObject({ insurer: "New Mutual" });
    expect(insured(cairn, NOW)).toBe(false);
    expect(db.notifications[0]).toMatchObject({ orgId: "rooflink", href: "/admin/protections", level: "action" });
    if (before) expect(matchRoofers(db, "Dumfries", "quote", NOW, 50).some((m) => m.rooferId === "cairn")).toBe(false);
    expect(checkLiability(db, "cairn", mark(db), NOW)).toMatchObject({ checkedBy: mark(db).id });
    expect(insured(cairn, NOW)).toBe(true);
    expect(db.notifications[0]).toMatchObject({ orgId: "cairn", href: "/r/insurance" });
    expect(updateLiability(db, cairn, { insurer: "Old", cover: 2, expires: "2026-12-01" }, cairnOwner(db), NOW)).toMatchObject({ error: expect.stringMatching(/already ended/) });
  });

  it("an expired policy takes a company out of homeowner matching", () => {
    const db = seedDb(NOW);
    const all = matchRoofers(db, "Dumfries", "quote", NOW, 50);
    expect(all.length).toBeGreaterThan(0);
    const first = org(db, all[0].rooferId);
    first.liability!.expires = "2027-01-01";
    expect(matchRoofers(db, "Dumfries", "quote", NOW, 50).some((m) => m.rooferId === first.id)).toBe(false);
  });

  it("reminds the owner 30 and 7 days before, and the day after it ends", () => {
    const db = seedDb(NOW);
    for (const o of db.orgs) if (o.kind === "roofer") o.liability!.expires = "2027-06-30";
    org(db, "cairn").liability!.expires = new Date(NOW + 30 * DAY).toISOString().slice(0, 10);
    expect(insuranceReminders(db, NOW)).toBe(1);
    expect(db.notifications[0]).toMatchObject({ orgId: "cairn", roles: ["owner"], text: expect.stringMatching(/ends in 30 days/) });
    expect(insuranceReminders(db, NOW + DAY)).toBe(0);
    expect(insuranceReminders(db, NOW + 31 * DAY)).toBe(1);
    expect(db.notifications[0].text).toMatch(/has ended/);
  });
});

describe("joining needs insurance", () => {
  const raw = { company: "Solway Slaters Ltd", town: "Annan", areas: "DG", owner: "Ewan Bell", phone: "07700 900555", email: "ewan@example.com", insurer: "Sample Mutual", cover: "5", expires: "2027-09-30" };
  const form = (o: Record<string, unknown> = {}) => JoinForm.parse({ ...raw, ...o }) as JoinInput;
  it("asks for the insurer, cover and end date, and a policy in date", () => {
    expect(JoinForm.safeParse({ ...raw, insurer: "" }).error?.issues[0].message).toMatch(/insurer/);
    expect(JoinForm.safeParse({ ...raw, cover: "3" }).error?.issues[0].message).toMatch(/cover/);
    const db = seedDb(NOW, { compact: true });
    expect(askToJoin(db, form({ expires: "2026-12-31" }), "ip", NOW)).toMatchObject({ field: "expires" });
  });
  it("is only approved once the system owner has seen the certificate, and the company starts insured", () => {
    const db = seedDb(NOW, { compact: true });
    const r = askToJoin(db, form(), "ip", NOW);
    if ("error" in r) throw new Error(r.error);
    expect(r.insurance).toEqual({ insurer: "Sample Mutual", cover: 5, expires: "2027-09-30" });
    expect(approveJoin(db, r.id, mark(db), NOW)).toMatchObject({ error: expect.stringMatching(/seen their public liability certificate/) });
    const o = approveJoin(db, r.id, mark(db), NOW, true);
    if ("error" in o) throw new Error(o.error);
    expect(o.liability).toMatchObject({ insurer: "Sample Mutual", cover: 5, checkedBy: mark(db).id });
    expect(insured(o, NOW)).toBe(true);
  });
});

describe("the owner's checklist and the legal page", () => {
  it("shows placeholders until the company is entered, then its details", () => {
    const db = seedDb(NOW, { compact: true });
    expect(operatorOf(db)).toMatchObject({ filled: false, company: "[Company name to be confirmed]" });
    const c = CompanyInput.parse({ name: "Example Ltd", number: "sc123456", tradingAs: "Example Roofs", ico: "za123456", email: "privacy@example.com" });
    expect(c).toMatchObject({ number: "SC123456", ico: "ZA123456" });
    expect(CompanyInput.safeParse({ ...c, number: "123" }).error?.issues[0].message).toMatch(/Companies House/);
    org(db, "rooflink").protections = { company: { ...c, at: "" } };
    expect(operatorOf(db)).toMatchObject({ filled: true, company: "Example Ltd, trading as Example Roofs (company number SC123456)", email: "privacy@example.com", ico: "ZA123456" });
  });
  it("ticks each protection off from the data", () => {
    const db = seedDb(NOW, { compact: true });
    const done = (e = env) => Object.fromEntries(protectionChecklist(db, NOW, e, "v1").map((i) => [i.id, i.done]));
    expect(done()).toEqual({ terms: false, insurance: true, logins: false, data: false, own: false });
    org(db, "cairn").liability!.checkedAt = undefined;
    expect(done().insurance).toBe(false);
    const plat = org(db, "rooflink");
    plat.protections = { solicitorVersion: "v1", solicitorCheckedAt: "x", company: { name: "E", number: "12345678", tradingAs: "", ico: "ZA123456", email: "a@b.co", address: "", at: "" },
      insurance: { pi: { insurer: "A", expires: "2027-12-31", at: "" }, cyber: { insurer: "B", expires: "2027-12-31", at: "" } } };
    expect(done({ demoMode: false, texts: true, email: true })).toEqual({ terms: true, insurance: false, logins: true, data: true, own: true });
    expect(protectionChecklist(db, NOW, env, "v2")[0].done).toBe(false); // new terms version: a solicitor reads it again
  });
});
