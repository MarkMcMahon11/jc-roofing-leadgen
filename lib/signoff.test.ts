import { describe, expect, it } from "vitest";
import { checkSignoff, docNo, signoffLine } from "./signoff";

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(400, 7)]).toString("base64");
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2000, 3)]).toString("base64");

describe("checkSignoff", () => {
  it("accepts a name, condition and signature", () => {
    const r = checkSignoff({ name: "  Gary Bell ", role: "Site foreman", allGood: true, sig: png });
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.v.name).toBe("Gary Bell"); expect(r.v.sig?.length).toBeGreaterThan(200); expect(r.v.photo).toBeUndefined(); }
  });
  it("needs a name, a condition and a signature", () => {
    expect(checkSignoff({ name: "", allGood: true, sig: png })).toMatchObject({ ok: false, error: /name/ });
    expect(checkSignoff({ name: "Gary", sig: png })).toMatchObject({ ok: false, error: /everything/ });
    expect(checkSignoff({ name: "Gary", allGood: true })).toMatchObject({ ok: false, error: /signature/ });
  });
  it("needs to know what's wrong when there's a problem", () => {
    expect(checkSignoff({ name: "Gary", allGood: false, sig: png })).toMatchObject({ ok: false, error: /wrong/ });
    expect(checkSignoff({ name: "Gary", allGood: false, note: "2 ridge tiles cracked", sig: png }).ok).toBe(true);
  });
  it("refuses something that isn't a signature image", () => {
    expect(checkSignoff({ name: "Gary", allGood: true, sig: jpeg })).toMatchObject({ ok: false, error: /signature/ });
    expect(checkSignoff({ name: "Gary", allGood: true, sig: "not base64 <script>" })).toMatchObject({ ok: false });
  });
  it("only lets 'nobody there' through where allowed, and then wants a photo", () => {
    expect(checkSignoff({ name: "", allGood: true, unsigned: "Nobody on site" })).toMatchObject({ ok: false, error: /name/ });
    const rules = { allowUnsigned: true, unsignedNeedsPhoto: true };
    expect(checkSignoff({ name: "", allGood: true, unsigned: "Nobody on site — left by the gate" }, rules)).toMatchObject({ ok: false, error: /photo/ });
    const ok = checkSignoff({ name: "", allGood: true, unsigned: "Nobody on site — left by the gate", photo: jpeg }, rules);
    expect(ok.ok).toBe(true);
    if (ok.ok) { expect(ok.v.name).toBe("Nobody on site"); expect(ok.v.sig).toBeUndefined(); expect(ok.v.photo).toBeDefined(); }
  });
  it("ignores a photo where photos aren't taken", () => {
    const r = checkSignoff({ name: "Gary", allGood: true, sig: png, photo: jpeg }, { photo: "none" });
    expect(r.ok && r.v.photo).toBeFalsy();
  });
});

describe("signoffLine", () => {
  const at = "2026-12-10T10:42:00Z";
  it("says who signed, their role and when (UK time)", () => {
    expect(signoffLine({ name: "Gary", role: "Site foreman", at, sig: "k", allGood: true })).toBe("signed for by Gary (Site foreman) at 10:42");
  });
  it("adds the problem, and says when nobody signed", () => {
    expect(signoffLine({ name: "Gary", at, sig: "k", allGood: false, note: "1 roll short" })).toBe("signed for by Gary at 10:42 · problem: 1 roll short");
    expect(signoffLine({ name: "Nobody on site", at, unsigned: "left by the gate", allGood: true })).toBe("not signed — left by the gate");
  });
  it("numbers documents by type", () => {
    expect(docNo("delivery", "HR-1053")).toBe("DN-HR-1053");
    expect(docNo("goods_in", "PO-2001")).toBe("GRN-PO-2001");
    expect(docNo("job", "j12")).toBe("SO-j12");
  });
});
