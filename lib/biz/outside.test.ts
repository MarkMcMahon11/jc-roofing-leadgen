import { describe, expect, it } from "vitest";
import { seedDb } from "../seed";
import { channelsFor, isMobile, nextOutsideRef, orderMessages, outsideAlerts, seedOutside } from "./outside";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const fresh = () => seedDb(NOW);

describe("ordering from suppliers who aren't on the network", () => {
  it("texts mobiles only, and emails when there's an address", () => {
    expect(isMobile("07700 900612")).toBe(true);
    expect(isMobile("+44 7700 900612")).toBe(true);
    expect(isMobile("01387 123456")).toBe(false);
    expect(channelsFor({ phone: "01387 123456", email: "a@b.co" })).toEqual({ sms: false, email: true });
    expect(channelsFor({ phone: "07700900612" })).toEqual({ sms: true, email: false });
  });
  it("numbers orders with the company's initials", () => {
    const db = fresh();
    const cairn = db.orgs.find((o) => o.id === "cairn")!;
    expect(nextOutsideRef(db, cairn)).toBe("CC-0001");
    expect(nextOutsideRef(db, { ...cairn, short: "Burns Roofing" })).toBe("BR-0001");
    seedOutside(db, "cairn", NOW);
    expect(nextOutsideRef(db, cairn)).toMatch(/-0003$/);
  });
  it("puts the private link, items and date in the text and email", () => {
    const db = fresh();
    seedOutside(db, "cairn", NOW);
    const cairn = db.orgs.find((o) => o.id === "cairn")!;
    const o = db.outsideOrders[0];
    const m = orderMessages(o, db.outsideSuppliers[0], cairn, "https://x.test/supply/abc");
    expect(m.sms).toContain("https://x.test/supply/abc");
    expect(m.sms).toContain("CAM-118");
    expect(m.emailBody).toContain("60 lengths Treated roofing batten");
    expect(m.emailBody.startsWith("Hi Gary")).toBe(true);
    expect(orderMessages(o, db.outsideSuppliers[0], cairn, "l", true).emailSubject).toMatch(/^Reminder/);
  });
  it("flags turned-down orders, silence for 2 days, and due-but-unconfirmed", () => {
    const db = fresh();
    seedOutside(db, "cairn", NOW);
    expect(outsideAlerts(db, "cairn", NOW)).toEqual([]);
    const o = db.outsideOrders[1];
    expect(outsideAlerts(db, "cairn", NOW + 3 * 86_400_000)[0]).toMatchObject({ level: "action", href: "/r/orders#outside" });
    expect(outsideAlerts(db, "cairn", NOW + 6 * 86_400_000)[0].level).toBe("warning");
    o.status = "declined"; o.reply = { at: "x", action: "decline", note: "Out of stock" };
    expect(outsideAlerts(db, "cairn", NOW)[0].text).toContain("Out of stock");
  });
});
