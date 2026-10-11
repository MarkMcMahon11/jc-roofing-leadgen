import { describe, expect, it } from "vitest";
import { cleanConsents, consentsFor, initialConsents, isAccepted, LEGAL_VERSION, requiredDone } from "./legal";
import { companyAgreement, recordAcceptance, visibleAcceptances } from "./biz/legal";
import type { Db, Org, User } from "./types";

const ok = (consents: Record<string, boolean>, version = LEGAL_VERSION) => ({ version, at: "2026-10-11T09:00:00Z", consents });

describe("legal acceptance", () => {
  it("shows the pop-up when nothing is saved or the version changed", () => {
    expect(isAccepted(null)).toBe(false);
    expect(isAccepted(ok({ privacy: true }))).toBe(true);
    expect(isAccepted(ok({ privacy: true }, "2020-01-01"))).toBe(false);
    expect(isAccepted(ok({ privacy: true }), null, "2099-01-01")).toBe(false);
  });

  it("enforces the required consents for each role", () => {
    expect(isAccepted(ok({ privacy: false, news: true }))).toBe(false);
    // owner / manager / platform must also accept the SA + DPA for their company
    for (const role of ["owner", "office", "manager", "platform"] as const) {
      expect(isAccepted(ok({ privacy: true }), role)).toBe(false);
      expect(isAccepted(ok({ privacy: true, sa_dpa: true }), role)).toBe(true);
    }
    // crew and drivers must acknowledge location sharing
    for (const role of ["crew", "driver"] as const) {
      expect(isAccepted(ok({ privacy: true }), role)).toBe(false);
      expect(isAccepted(ok({ privacy: true, location: true }), role)).toBe(true);
    }
    expect(isAccepted(ok({ privacy: true }), "yard")).toBe(true);
    expect(consentsFor("counter").map((c) => c.id)).toEqual(["privacy", "news"]);
  });

  it("starts with every box unticked and the optional one off", () => {
    expect(initialConsents("owner")).toEqual({ privacy: false, sa_dpa: false, news: false });
    expect(requiredDone(initialConsents("driver"), "driver")).toBe(false);
    expect(initialConsents(null, ok({ privacy: true, news: true }))).toEqual({ privacy: true, news: true });
    expect(initialConsents(null, ok({ privacy: true, news: true }, "old"))).toEqual({ privacy: false, news: false });
  });

  it("rejects unknown or non-boolean consents from the browser", () => {
    expect(cleanConsents({ privacy: true, hack: true })).toEqual({ privacy: true });
    expect(cleanConsents({ privacy: "yes" })).toBeNull();
    expect(cleanConsents([true])).toBeNull();
  });
});

describe("server acceptance records", () => {
  const org: Org = { id: "r1", kind: "roofer", name: "Solway Roofing (demo)", short: "SR", town: "Annan", phone: "", color: "#000" };
  const owner: User = { id: "u1", orgId: "r1", name: "Ann Owner", role: "owner" };
  const crew: User = { id: "u2", orgId: "r1", name: "Cal Crew", role: "crew" };
  const mk = () => ({ legalAcceptances: [], dataRequests: [], counters: { order: 0, po: 0, id: 0 } }) as unknown as Db;

  it("records owner SA + DPA acceptance and refuses missing required ticks or old versions", () => {
    const db = mk();
    expect(recordAcceptance(db, owner, org, { version: LEGAL_VERSION, consents: { privacy: true } }, "t")).toMatch(/required/);
    expect(recordAcceptance(db, owner, org, { version: "old", consents: { privacy: true, sa_dpa: true } }, "t")).toMatch(/updated/);
    const r = recordAcceptance(db, owner, org, { version: LEGAL_VERSION, consents: { privacy: true, sa_dpa: true, news: false } }, "2026-10-11T10:00:00Z");
    expect(typeof r).toBe("object");
    expect(companyAgreement(db, "r1")).toMatchObject({ name: "Ann Owner", company: "Solway Roofing", version: LEGAL_VERSION });
    // same answers again: no duplicate record
    recordAcceptance(db, owner, org, { version: LEGAL_VERSION, consents: { privacy: true, sa_dpa: true, news: false } }, "t2");
    expect(db.legalAcceptances).toHaveLength(1);
    recordAcceptance(db, crew, org, { version: LEGAL_VERSION, consents: { privacy: true, location: true } }, "t3");
    expect(visibleAcceptances(db, crew)).toHaveLength(1);
    expect(visibleAcceptances(db, owner)).toHaveLength(2);
    expect(visibleAcceptances(db, { id: "m", orgId: "other", name: "Mark", role: "platform" })).toHaveLength(2);
  });
});
