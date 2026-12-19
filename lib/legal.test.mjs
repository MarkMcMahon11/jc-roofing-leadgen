// Acceptance logic for the privacy pop-up. Run: npm test  (Node's built-in test runner, no extra packages)
import { test } from "node:test";
import assert from "node:assert/strict";
import { AGREEMENT_ID, cleanConsents, CONSENTS, defaultConsents, LEGAL_VERSION, makeAcceptance, needsAcceptance, ownerAcceptance, parseAcceptance, requestDue, requiredMet, staffNoticeLine, SUBPROCESSORS } from "./legal.ts";

const ticked = { privacy: true, adult: true, marketing: false };

test("first visit: nothing stored means the pop-up shows", () => {
  assert.equal(needsAcceptance(null), true);
  assert.equal(needsAcceptance(""), true);
  assert.equal(needsAcceptance("not json"), true);
});

test("optional consents start unticked", () => {
  const d = defaultConsents();
  assert.equal(d.adult, false);
  assert.equal(d.marketing, false);
  assert.equal(requiredMet(d), false);
});

test("required consents are enforced", () => {
  assert.equal(requiredMet({ privacy: false, adult: true }), false);
  // 18 or over and owner (or the owner's permission) is required
  assert.equal(requiredMet({ privacy: true, adult: false }), false);
  // contacting someone about their own quote is a step before a contract, not consent: no tickbox for it
  assert.equal(CONSENTS.some((c) => c.id === "contact"), false);
  assert.equal(requiredMet(ticked), true);
  assert.throws(() => makeAcceptance({ privacy: true }));
  // a stored record missing a required tick is not an acceptance
  assert.equal(needsAcceptance(JSON.stringify({ version: LEGAL_VERSION, at: "2026-10-11T10:00:00Z", consents: { privacy: true } })), true);
});

test("accepted for this version: the pop-up stays hidden", () => {
  const a = makeAcceptance({ ...ticked, marketing: true });
  assert.equal(a.version, LEGAL_VERSION);
  assert.equal(needsAcceptance(JSON.stringify(a)), false);
  assert.equal(parseAcceptance(JSON.stringify(a)).consents.marketing, true);
});

test("a new LEGAL_VERSION shows the pop-up again", () => {
  const old = { ...makeAcceptance(ticked), version: "2020-01-01" };
  assert.equal(needsAcceptance(JSON.stringify(old)), true);
  assert.equal(needsAcceptance(JSON.stringify(makeAcceptance(ticked)), "2099-01-01"), true);
});

test("unknown or non-boolean consent values are dropped", () => {
  assert.deepEqual(cleanConsents({ privacy: "yes", contact: true, evil: true }), { privacy: false, adult: false, marketing: false });
  assert.equal(cleanConsents([true]), null);
});

test("owners must also accept the agreement on behalf of the business", () => {
  assert.equal(requiredMet({ privacy: true }, "owner"), false);
  assert.equal(requiredMet({ privacy: true, [AGREEMENT_ID]: true }, "owner"), true);
  const rec = { id: "1", kind: "acceptance", userId: "owner", role: "owner", company: "Cairn Campbell Roofing", name: "Cairn Campbell", version: LEGAL_VERSION, consents: { privacy: true, [AGREEMENT_ID]: true }, at: "x", userAgent: "" };
  assert.equal(ownerAcceptance({ rev: 1, records: [rec], requests: [] })?.name, "Cairn Campbell");
  assert.equal(ownerAcceptance({ rev: 1, records: [{ ...rec, version: "old" }], requests: [] }), null);
});

test("only optional consents may be pre-set off; nothing is pre-ticked", () => {
  for (const c of CONSENTS) assert.equal(defaultConsents()[c.id] ?? false, false);
  assert.ok(CONSENTS.some((c) => c.id === "adult" && c.required));
  assert.ok(CONSENTS.some((c) => c.id === "marketing" && !c.required));
});

test("privacy requests are due one month later", () => {
  assert.equal(requestDue({ at: "2026-12-01T10:00:00.000Z" }), "2027-01-01T10:00:00.000Z");
  assert.equal(requestDue({ at: "2027-02-01T10:00:00.000Z" }), "2027-03-01T10:00:00.000Z");
  // no 31 February: the last day of February instead (leap year too)
  assert.equal(requestDue({ at: "2027-01-31T10:00:00.000Z" }), "2027-02-28T10:00:00.000Z");
  assert.equal(requestDue({ at: "2028-01-30T10:00:00.000Z" }), "2028-02-29T10:00:00.000Z");
});

test("staff WhatsApp notice says no location tracking and links the staff section", () => {
  const line = staffNoticeLine("https://example.test");
  assert.match(line, /don't track your location/);
  assert.match(line, /https:\/\/example\.test\/legal#staff/);
});

test("services that are switched off are marked, and none is listed twice", () => {
  const names = SUBPROCESSORS.map((s) => s.name);
  assert.equal(new Set(names).size, names.length);
  for (const n of ["Anthropic", "Twilio", "Resend"]) assert.equal(SUBPROCESSORS.find((s) => s.name === n)?.status, "off");
});
