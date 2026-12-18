import { describe, expect, it } from "vitest";
import { seedDb } from "./seed";
import { applyDemoPhones } from "./biz/staff";
import { codeHash, codeMatches, liveCode, maskPhone, mayRequest, normalizePhone, pruneCodes, ukDisplay, userByPhone } from "./phone-login";
import type { LoginCode } from "./types";

const NOW = Date.parse("2026-12-09T11:00:00Z");
const code = (o: Partial<LoginCode>): LoginCode => ({ id: "x", phone: "+447700900101", userId: "h-manager", hash: "h", createdAt: new Date(NOW).toISOString(), expiresAt: new Date(NOW + 600_000).toISOString(), attempts: 0, ...o });

describe("sign in by text code", () => {
  it("reads UK mobiles however people type them, and nothing else", () => {
    for (const ok of ["07700 900101", "07700900101", "+44 7700 900101", "447700900101", "0044 7700 900101", "(07700) 900-101"]) expect(normalizePhone(ok), ok).toBe("+447700900101");
    for (const bad of ["01387 123456", "0770090010", "+1 555 867 5309", "hello", "", "077009001011"]) expect(normalizePhone(bad), bad).toBeNull();
    expect(ukDisplay("+447700900101")).toBe("07700 900101");
    expect(maskPhone("+447700900101")).toBe("07••• •••101");
  });

  it("checks a code against its hash only, and only 6 digits", () => {
    const c = { id: "abc", hash: codeHash("abc", "123456") };
    expect(codeMatches(c, "123456")).toBe(true);
    expect(codeMatches(c, "123457")).toBe(false);
    expect(codeMatches({ id: "other", hash: c.hash }, "123456")).toBe(false); // the hash is tied to its code record
    for (const bad of ["12345", "1234567", "abcdef", ""]) expect(codeMatches(c, bad)).toBe(false);
    expect(c.hash).not.toContain("123456");
  });

  it("limits codes per number (3 in 15 minutes) and per connection (10 an hour)", () => {
    const db = seedDb(NOW, { compact: true });
    db.loginCodes = [code({ id: "1" }), code({ id: "2" })];
    expect(mayRequest(db, "+447700900101", "ip1", NOW)).toBeNull();
    db.loginCodes.push(code({ id: "3" }));
    expect(mayRequest(db, "+447700900101", "ip1", NOW)).toMatch(/15 minutes/);
    expect(mayRequest(db, "+447700900102", "ip1", NOW)).toBeNull();
    db.loginCodes = Array.from({ length: 10 }, (_, i) => code({ id: `i${i}`, phone: `+4477009002${String(i).padStart(2, "0")}`, ip: "ip9" }));
    expect(mayRequest(db, "+447700900101", "ip9", NOW)).toMatch(/an hour/);
  });

  it("checks the newest live code; used, expired and old codes drop out", () => {
    const db = seedDb(NOW, { compact: true });
    db.loginCodes = [
      code({ id: "old", createdAt: new Date(NOW - 2 * 3_600_000).toISOString(), expiresAt: new Date(NOW - 2 * 3_600_000 + 600_000).toISOString() }),
      code({ id: "used", hash: "", createdAt: new Date(NOW - 60_000).toISOString() }),
      code({ id: "older", createdAt: new Date(NOW - 120_000).toISOString() }),
      code({ id: "newest", createdAt: new Date(NOW - 30_000).toISOString() }),
      code({ id: "expired", createdAt: new Date(NOW - 20 * 60_000).toISOString(), expiresAt: new Date(NOW - 10 * 60_000).toISOString() }),
    ];
    expect(liveCode(db, "+447700900101", NOW)?.id).toBe("newest");
    pruneCodes(db, NOW);
    expect(db.loginCodes.map((c) => c.id)).toEqual(["used", "older", "newest", "expired"]); // kept an hour for the limits
  });

  it("demo numbers belong to Healeys' and Cairn Campbell's people, one number per person", () => {
    for (const compact of [true, false]) {
      const db = seedDb(NOW, { compact });
      expect(userByPhone(db, "+447700900101")?.name).toBe("Chris");
      expect(userByPhone(db, "+447700900104")?.name).toBe("Rab");
      expect(userByPhone(db, "+447700900201")?.id).toBe("cairn-owner");
      expect(userByPhone(db, "+447700900999")).toBeUndefined();
      applyDemoPhones(db);
      const phones = db.users.map((u) => u.phone).filter(Boolean);
      expect(new Set(phones).size).toBe(phones.length);
    }
  });
});
