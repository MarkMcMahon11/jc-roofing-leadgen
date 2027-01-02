import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import type { Db, User } from "../types";
import { approveJoin, askToJoin, declineJoin, JoinForm, JOIN_KEEP_DAYS, newOrgCode, newOrgId, setupSteps, shortCompany, tidyJoinRequests, type JoinInput } from "./join";
import { userByPhone } from "../phone-login";

const NOW = Date.parse("2026-12-30T10:00:00Z");
const DAY = 86_400_000;
const form = (o: Record<string, unknown> = {}) => JoinForm.parse({
  company: "Solway Slaters Ltd", town: "Annan", areas: "dg, CA", owner: "Ewan Bell", phone: "07700 900555",
  email: "ewan@example.com", color: "#15803d", suppliers: ["healeys", "nope"], note: "Two crews, mostly slate.",
  insurer: "Sample Mutual", cover: "5", expires: "2027-09-30", ...o,
}) as JoinInput;
const mark = (db: Db) => db.users.find((u) => u.role === "platform") as User;
const fresh = () => seedDb(NOW, { compact: true });

describe("the sign-up form", () => {
  it("tidies what people type", () => {
    const v = form();
    expect(v.areas).toEqual(["DG", "CA"]);
    expect(v.phone).toBe("+447700900555");
  });
  it("says exactly what's wrong", () => {
    const bad = (o: Record<string, unknown>) => JoinForm.safeParse({ ...form(), phone: "07700 900555", areas: "DG", ...o });
    expect(bad({ areas: "DG1" }).error?.issues[0].message).toMatch(/"DG1" isn't a postcode area/);
    expect(bad({ areas: "  " }).error?.issues[0].message).toMatch(/at least one postcode area/);
    expect(bad({ phone: "01387 123456" }).error?.issues[0].message).toMatch(/UK mobile/);
    expect(bad({ owner: "Ewan" }).error?.issues[0].message).toMatch(/first and last name/);
    expect(bad({ email: "ewan" }).error?.issues[0].message).toMatch(/email/);
    expect(bad({ color: "#ffff00" }).success).toBe(false); // white writing must be readable on the header
  });
});

describe("asking to join", () => {
  it("files the request, tells the system owner and thanks the person who asked", () => {
    const db = fresh();
    const r = askToJoin(db, form(), "ip1", NOW);
    if ("error" in r) throw new Error(r.error);
    expect(r.status).toBe("new");
    expect(r.suppliers).toEqual(["healeys"]); // only suppliers really on the network
    expect(db.notifications[0]).toMatchObject({ orgId: "rooflink", href: "/admin/join", level: "action" });
    const sent = db.messages.filter((m) => m.ref === r.id);
    expect(sent.map((m) => m.channel).sort()).toEqual(["email", "sms"]);
    expect(sent[0].body).toMatch(/we've got Solway Slaters Ltd's request/);
  });
  it("turns away a mobile or company that's already there, and too many tries", () => {
    const db = fresh();
    const cairnOwner = db.users.find((u) => u.orgId === "cairn" && u.role === "owner")!;
    cairnOwner.phone = "+447700900111";
    expect(askToJoin(db, form({ phone: "07700 900111" }), "ip", NOW)).toMatchObject({ field: "phone", error: expect.stringMatching(/already signs in/) });
    expect(askToJoin(db, form({ company: "Cairn Campbell Roofing" }), "ip", NOW)).toMatchObject({ field: "company" });
    expect("id" in askToJoin(db, form(), "ip", NOW)).toBe(true);
    expect(askToJoin(db, form({ company: "Other Co" }), "ip", NOW)).toMatchObject({ field: "phone", error: expect.stringMatching(/already a request/) });
    expect("id" in askToJoin(db, form({ company: "Two Co", phone: "07700 900556" }), "ip", NOW)).toBe(true);
    expect("id" in askToJoin(db, form({ company: "Three Co", phone: "07700 900557" }), "ip", NOW)).toBe(true);
    expect(askToJoin(db, form({ company: "Four Co", phone: "07700 900558" }), "ip", NOW)).toMatchObject({ error: expect.stringMatching(/Too many requests/) });
    expect("id" in askToJoin(db, form({ company: "Four Co", phone: "07700 900558" }), "ip", NOW + DAY + 1)).toBe(true);
  });
});

describe("the system owner decides", () => {
  it("approving puts the company on the network, ready to sign in by text", () => {
    const db = fresh();
    const r = askToJoin(db, form(), "ip", NOW);
    if ("error" in r) throw new Error(r.error);
    const org = approveJoin(db, r.id, mark(db), NOW + 1000, true);
    if ("error" in org) throw new Error(org.error);
    expect(org).toMatchObject({ id: "solway-slaters", kind: "roofer", name: "Solway Slaters Ltd", short: "Solway Slaters", town: "Annan", color: "#15803d", trusted: ["healeys"], preferred: "healeys" });
    expect(org.quotePage).toMatchObject({ on: false, areas: ["DG", "CA"] }); // off until they've checked the prices
    expect(org.joinedAt).toBeTruthy();
    expect(userByPhone(db, "+447700900555")).toMatchObject({ orgId: org.id, role: "owner", name: "Ewan Bell" });
    expect(r).toMatchObject({ status: "approved", orgId: org.id, decidedBy: "mark" });
    expect(db.notifications.some((n) => n.orgId === "healeys" && /Solway Slaters Ltd \(Annan\) has joined/.test(n.text))).toBe(true);
    expect(db.messages.find((m) => m.ref === r.id && m.reason === "join: approved" && m.channel === "sms")?.body).toMatch(/Sign in with this mobile/);
    expect(approveJoin(db, r.id, mark(db), NOW, true)).toMatchObject({ error: expect.stringMatching(/already approved/) });
  });
  it("declining tells them, with the reason if there is one", () => {
    const db = fresh();
    const r = askToJoin(db, form(), "ip", NOW);
    if ("error" in r) throw new Error(r.error);
    declineJoin(db, r.id, mark(db), "We only cover Dumfries & Galloway for now", NOW);
    expect(r.status).toBe("declined");
    expect(db.messages.find((m) => m.reason === "join: declined" && m.channel === "sms")?.body).toBe("D&G Roof Network: sorry Ewan, we can't add Solway Slaters Ltd to the network just now. We only cover Dumfries & Galloway for now.");
    expect(db.orgs.some((o) => o.name === "Solway Slaters Ltd")).toBe(false);
  });
  it("decided requests are deleted after 90 days; waiting ones stay", () => {
    const db = fresh();
    const a = askToJoin(db, form(), "ip", NOW);
    const b = askToJoin(db, form({ company: "B Co", phone: "07700 900560" }), "ip2", NOW);
    if ("error" in a || "error" in b) throw new Error("setup");
    declineJoin(db, a.id, mark(db), "", NOW);
    expect(tidyJoinRequests(db, NOW + (JOIN_KEEP_DAYS - 1) * DAY)).toBe(0);
    expect(tidyJoinRequests(db, NOW + (JOIN_KEEP_DAYS + 1) * DAY)).toBe(1);
    expect(db.joinRequests.map((r) => r.id)).toEqual([b.id]);
  });
});

describe("names, references and first steps", () => {
  it("gives each company its own id and job-reference letters", () => {
    const db = fresh();
    expect(newOrgId(db, "Cairn")).toBe("cairn-2"); // "cairn" is taken
    expect(newOrgId(db, "Smith & Sons Roofing Ltd")).toBe("smith-sons-roofing");
    expect(newOrgCode(db, "Smith & Sons Roofing")).toBe("SS");
    expect(newOrgCode(db, "Cairn Campbell")).not.toBe("CC"); // Cairn Campbell already uses CC
    expect(shortCompany("Smith & Sons Roofing Ltd")).toBe("Smith & Sons Roofing");
  });
  it("ticks off the first steps as the company does them", () => {
    const db = fresh();
    const r = askToJoin(db, form(), "ip", NOW);
    if ("error" in r) throw new Error(r.error);
    const org = approveJoin(db, r.id, mark(db), NOW, true);
    if ("error" in org) throw new Error(org.error);
    expect(setupSteps(db, org).filter((s) => s.done)).toEqual([]);
    org.bank = { name: "Solway Slaters Ltd", sortCode: "80-22-60", account: "12345678" };
    org.quotePage!.on = true;
    expect(setupSteps(db, org).filter((s) => s.done).map((s) => s.id)).toEqual(["quote", "bank"]);
  });
});
