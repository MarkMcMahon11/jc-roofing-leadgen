import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => {} }));
import { claimBatch, fromHeader, toE164 } from "./deliver";
import type { Db, Message } from "./types";

const msg = (id: string, over: Partial<Message> = {}): Message => ({ id, orgId: "cairn", at: new Date(Date.parse("2026-12-10T10:00:00Z")).toISOString(), channel: "sms", to: "07700 900123", toName: "Fiona", body: "hi", reason: "test", status: "queued", ...over });
const db = (messages: Message[]) => ({ messages, orgs: [{ id: "cairn", name: "Cairn Campbell (demo)" }], users: [{ id: "u1", orgId: "cairn", role: "owner", name: "Owner", phone: "+447700900999" }] }) as unknown as Db;
const now = Date.parse("2026-12-10T10:05:00Z");

describe("sending texts and emails for real", () => {
  it("UK mobiles to +44; landlines and junk refused", () => {
    expect(toE164("07700 900123")).toBe("+447700900123");
    expect(toE164("+44 7700 900123")).toBe("+447700900123");
    expect(toE164("0044 7700 900123")).toBe("+447700900123");
    expect(toE164("01387 123456")).toBeNull();
    expect(toE164("owner")).toBeNull();
  });
  it("emails say who they're from", () => {
    expect(fromHeader("Cairn Campbell (demo)", "D&G Roof Network <hello@dgroof.net>")).toBe("Cairn Campbell via D&G Roof Network <hello@dgroof.net>");
    expect(fromHeader("A \"B\" <C>", "hello@dgroof.net")).toBe("A B C via D&G Roof Network <hello@dgroof.net>");
  });
  it("claims oldest first, once; skips what can't be sent and old backlog", () => {
    const d = db([
      msg("new", { at: "2026-12-10T10:04:00.000Z" }),
      msg("mail", { channel: "email", to: "f@example.com" }),
      msg("old", { at: "2026-12-08T10:00:00.000Z" }),
      msg("done", { status: "sent" }),
      msg("first", { at: "2026-12-10T09:00:00.000Z" }),
    ]);
    const jobs = claimBatch(d, now, { sms: true, email: false });
    expect(jobs.map((j) => j.id)).toEqual(["first", "new"]);
    expect(d.messages.find((m) => m.id === "first")?.status).toBe("sending");
    expect(d.messages.find((m) => m.id === "mail")?.status).toBe("queued"); // no email provider: stays queued
    expect(d.messages.find((m) => m.id === "old")?.status).toBe("queued");
    expect(claimBatch(d, now, { sms: true, email: false })).toEqual([]); // nothing is sent twice
  });
  it("'owner' goes to the owner's own mobile; WhatsApp goes as a text; stuck sends are marked failed", () => {
    const d = db([msg("w", { channel: "whatsapp", to: "owner" }), msg("stuck", { status: "sending", claimedAt: "2026-12-10T09:00:00.000Z" })]);
    const [j] = claimBatch(d, now, { sms: true, email: true });
    expect(j.to).toBe("+447700900999");
    expect(d.messages[0].via).toBe("sms");
    expect(d.messages[1].status).toBe("failed");
  });
});
