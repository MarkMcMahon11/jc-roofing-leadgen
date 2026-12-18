import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import { allowed, canUseInbox, contactsFor, homeParty, mine, orgParty, parseParty, partyKey, roofersForHome, unreadIn, unreadTotal } from "./inbox";

const NOW = Date.parse("2026-12-09T11:00:00Z");

describe("messages: who may write to whom", () => {
  const db = seedDb(NOW, { compact: true });
  const org = (id: string) => db.orgs.find((o) => o.id === id)!;

  it("Healeys and Cairn Campbell can write to each other; Cairn Campbell and its customer can too", () => {
    expect(contactsFor(db, org("healeys")).map(partyKey)).toEqual(["org:cairn"]);
    expect(contactsFor(db, org("cairn")).map(partyKey).sort()).toEqual(["home:h_1", "org:healeys"]);
    expect(roofersForHome(db, "h_1")).toEqual(["cairn"]);
    expect(allowed(db, homeParty("h_1"), orgParty("cairn"))).toBe(true);
    expect(allowed(db, orgParty("cairn"), homeParty("h_1"))).toBe(true);
  });

  it("nobody can write to people they don't deal with", () => {
    expect(allowed(db, orgParty("healeys"), homeParty("h_1"))).toBe(false); // a supplier never writes to homeowners
    expect(allowed(db, homeParty("h_1"), orgParty("healeys"))).toBe(false);
    expect(allowed(db, orgParty("cairn"), orgParty("cairn"))).toBe(false);
    expect(allowed(db, homeParty("h_1"), homeParty("h_1"))).toBe(false);
    const full = seedDb(NOW);
    const stranger = full.orgs.find((o) => o.kind === "roofer" && o.id !== "cairn" && !full.serviceRequests.some((r) => r.offers.some((x) => x.rooferId === o.id)))!;
    expect(allowed(full, orgParty(stranger.id), homeParty("h_1"))).toBe(false);
  });

  it("a declined or withdrawn request ends the conversation rights", () => {
    const d = seedDb(NOW, { compact: true });
    d.serviceRequests[0].offers[0].status = "declined";
    expect(allowed(d, homeParty("h_1"), orgParty("cairn"))).toBe(false);
    expect(contactsFor(d, d.orgs.find((o) => o.id === "cairn")!).map(partyKey)).toEqual(["org:healeys"]);
  });

  it("only the office roles use the inbox", () => {
    expect(["manager", "counter", "owner", "office"].every((r) => canUseInbox(r as never))).toBe(true);
    expect(["yard", "driver", "crew", "platform"].some((r) => canUseInbox(r as never))).toBe(false);
  });

  it("party keys are strict", () => {
    expect(parseParty("org:cairn")).toEqual({ kind: "org", id: "cairn" });
    expect(parseParty("home:h_1")).toEqual({ kind: "home", id: "h_1" });
    for (const bad of ["cairn", "user:cairn", "org:", "org:a/b", "home:<script>"]) expect(parseParty(bad)).toBeNull();
  });
});

describe("messages: sample conversations and unread counts", () => {
  it("Demo 1: Healeys has Cairn Campbell's thank-you unread; Cairn Campbell has Fiona's question unread", () => {
    const db = seedDb(NOW, { compact: true });
    expect(unreadTotal(db, orgParty("healeys"))).toBe(1);
    expect(unreadTotal(db, orgParty("cairn"))).toBe(1);
    expect(unreadTotal(db, homeParty("h_1"))).toBe(0);
    const fiona = mine(db, homeParty("h_1"));
    expect(fiona).toHaveLength(1);
    expect(unreadIn(fiona[0], orgParty("cairn"))).toBe(1);
  });

  it("Demo 2 has the Healeys ↔ Cairn Campbell conversation, one with someone looking for work, and no customer conversation", () => {
    const db = seedDb(NOW);
    expect(db.conversations.filter((c) => c.a.kind !== "applicant" && c.b.kind !== "applicant").map((c) => c.id)).toEqual(["cv_1"]);
    expect(db.conversations.filter((c) => c.b.kind === "applicant" || c.a.kind === "applicant").length).toBe(1);
    expect(db.conversations.some((c) => c.a.kind === "home" || c.b.kind === "home")).toBe(false);
    expect(unreadTotal(db, orgParty("healeys"))).toBe(1);
  });
});
