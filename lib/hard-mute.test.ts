import { describe, expect, it } from "vitest";
import { liveMute, muteEnd, MUTE_HOUR } from "./hard-mute";

const t = (iso: string) => Date.parse(iso);

describe("muteEnd", () => {
  it("mutes for an hour", () => {
    expect(muteEnd("hour", t("2026-12-10T15:00:00Z"))).toBe(t("2026-12-10T16:00:00Z"));
  });
  it("mutes until UK midnight in winter (GMT)", () => {
    expect(muteEnd("today", t("2026-12-10T15:00:00Z"))).toBe(t("2026-12-11T00:00:00Z"));
  });
  it("mutes until UK midnight in summer (BST is an hour ahead)", () => {
    expect(muteEnd("today", t("2026-07-10T15:00:00Z"))).toBe(t("2026-07-10T23:00:00Z"));
    expect(muteEnd("today", t("2026-07-10T22:30:00Z"))).toBe(t("2026-07-10T23:00:00Z")); // 23:30 BST
  });
});

describe("liveMute", () => {
  const now = t("2026-12-10T15:00:00Z");
  it("is off when nothing (or junk) is saved", () => {
    expect(liveMute(null, now)).toBe(0);
    expect(liveMute("abc", now)).toBe(0);
  });
  it("is off once the time has passed", () => {
    expect(liveMute(String(now - 1), now)).toBe(0);
  });
  it("returns the end time while running", () => {
    expect(liveMute(String(now + MUTE_HOUR), now)).toBe(now + MUTE_HOUR);
  });
  it("ignores an end time more than a day away", () => {
    expect(liveMute(String(now + 30 * MUTE_HOUR), now)).toBe(0);
  });
});
