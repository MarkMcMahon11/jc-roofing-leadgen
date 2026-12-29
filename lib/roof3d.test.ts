import { describe, expect, it } from "vitest";
import {
  DEFAULT_SIZE, HouseSpec, PANEL, WALLS, captionAt, chimneyX, guessSpec, houseLine, lookFromDetails, panelLayout, panelsFor, pitchDeg, pitchOf, progressOf, roofArea, roofHex,
  sizeOf, stageAt, stagesFor, totalTime, wallFromPixels, wallHex, wallMetres,
} from "./roof3d";

const solid = (hex: string, w = 40, h = 40) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set([r, g, b, 255], i * 4);
  return px;
};

describe("guessSpec", () => {
  it("starts from the quote page answers", () => {
    expect(guessSpec({ propertyType: "bungalow", kind: "tile", colour: "Red" })).toMatchObject({ form: "bungalow", storeys: 1, kind: "tile", colour: "Red" });
    expect(guessSpec({ propertyType: "semi" })).toMatchObject({ form: "semi", storeys: 2, kind: "slate", colour: "Blue-grey" });
    expect(guessSpec({ propertyType: "tenement" })).toMatchObject({ form: "terrace", storeys: 3 });
    expect(guessSpec({})).toMatchObject({ form: "detached", storeys: 2, roof: "gable", chimney: true });
  });
  it("always makes a valid house", () => {
    for (const pt of ["tenement", "semi", "detached", "bungalow", undefined]) expect(HouseSpec.safeParse(guessSpec({ propertyType: pt })).success).toBe(true);
  });
});

describe("HouseSpec", () => {
  it("refuses anything outside the choices", () => {
    const ok = guessSpec({});
    expect(HouseSpec.safeParse({ ...ok, storeys: 4 }).success).toBe(false);
    expect(HouseSpec.safeParse({ ...ok, wall: "<script>" }).success).toBe(false);
    expect(HouseSpec.safeParse({ ...ok, colour: "x".repeat(31) }).success).toBe(false);
    expect(HouseSpec.safeParse({ ...ok, roof: "mansard" }).success).toBe(false);
  });
});

describe("colours", () => {
  it("knows the quote page's colours and falls back sensibly", () => {
    expect(roofHex("Blue-grey", "slate")).toBe("#4f5964");
    expect(roofHex(" terracotta ", "tile")).toBe("#b4572f");
    expect(roofHex("Mystery", "tile")).toBe("#a5532f");
    expect(roofHex("Mystery", "slate")).toBe("#4f5964");
  });
  it("matches a photo's walls to the nearest common finish", () => {
    for (const [id, , hex] of WALLS) expect(wallFromPixels(solid(hex), 40, 40)).toBe(id);
    expect(wallFromPixels(solid("#ffffff"), 40, 40)).toBe("white"); // all glare: nothing to read
    expect(wallFromPixels(solid("#a05a40"), 40, 40)).toBe("red-stone");
  });
  it("ignores windows and the sky", () => {
    const w = 40, h = 40, px = solid(wallHex("red-brick"), w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x + y) % 7 === 0) px.set([10, 10, 12, 255], (y * w + x) * 4); // dark windows
    for (let y = 0; y < 12; y++) for (let x = 0; x < w; x++) px.set([200, 225, 245, 255], (y * w + x) * 4); // sky at the top
    expect(wallFromPixels(px, w, h)).toBe("red-brick");
  });
});

describe("the timelapse", () => {
  it("runs the re-roof in order, in 5 to 10 seconds", () => {
    for (const kind of ["slate", "tile"] as const) for (const ch of [true, false]) {
      const st = stagesFor(kind, ch);
      expect(st[0].id).toBe("today");
      expect(st.map((s) => s.id).slice(1, 3)).toEqual(["scaffold", "strip"]);
      expect(st.at(-1)!.id).toBe("done");
      expect(totalTime(st)).toBeGreaterThanOrEqual(5);
      expect(totalTime(st)).toBeLessThanOrEqual(10);
      st.forEach((s, i) => { expect(s.to).toBeGreaterThan(s.from); if (i) expect(s.from).toBe(st[i - 1].to); });
    }
  });
  it("hangs tiles on battens; slates go on sarking", () => {
    expect(stagesFor("tile", true).some((s) => s.id === "battens")).toBe(true);
    expect(stagesFor("slate", true).some((s) => s.id === "battens")).toBe(false);
    expect(stagesFor("slate", true).find((s) => s.id === "timber")!.text).toMatch(/sarking/);
  });
  it("mentions lead round the chimney only when there is one", () => {
    expect(stagesFor("slate", true).find((s) => s.id === "ridge")!.text).toMatch(/lead flashing/);
    expect(stagesFor("slate", false).find((s) => s.id === "ridge")!.text).not.toMatch(/chimney/);
  });
  it("shows how the scaffold goes up, step by step", () => {
    const st = stagesFor("slate", true), sc = st.find((s) => s.id === "scaffold")!;
    expect(captionAt(sc, sc.from)).toMatch(/base plates/);
    expect(captionAt(sc, sc.from + (sc.to - sc.from) * 0.5)).toMatch(/uprights/);
    expect(captionAt(sc, sc.to - 0.01)).toMatch(/guard rails/);
    expect(captionAt(st.find((s) => s.id === "strip")!, 0)).toBe("Old roof stripped"); // no beats: the title
  });
  it("finds the step and how far through it we are", () => {
    const st = stagesFor("tile", true);
    expect(stageAt(st, 0).id).toBe("today");
    expect(stageAt(st, 99).id).toBe("done");
    const cover = st.find((s) => s.id === "cover")!;
    expect(stageAt(st, (cover.from + cover.to) / 2)).toBe(cover);
    expect(progressOf(cover, cover.from - 1)).toBe(0);
    expect(progressOf(cover, cover.to + 1)).toBe(1);
    expect(progressOf(cover, (cover.from + cover.to) / 2)).toBeCloseTo(0.5);
    expect(progressOf(undefined, 3)).toBe(0);
  });
});

describe("for the roofer", () => {
  it("describes the home in one line", () => {
    expect(houseLine({ ...guessSpec({ propertyType: "semi" }), wall: "harl", wallFromPhoto: true })).toBe("Semi-detached · 2 floors · pointed-end roof · chimney · walls: grey roughcast (from their photo)");
    expect(houseLine({ ...guessSpec({ propertyType: "bungalow" }), roof: "hip", chimney: false })).toBe("Bungalow · 1 floor · roof sloped all round · no chimney · walls: white render");
  });
  it("reads slate or tile and the colour from the quote's details", () => {
    expect(lookFromDetails("Natural slate (Blue-grey)")).toEqual({ kind: "slate", colour: "Blue-grey" });
    expect(lookFromDetails("Clay tile (Terracotta)")).toEqual({ kind: "tile", colour: "Terracotta" });
    expect(lookFromDetails("Concrete tile")).toEqual({ kind: "tile", colour: "Terracotta" });
    expect(lookFromDetails("New roof")).toEqual({ kind: "slate", colour: "Blue-grey" });
  });
});

describe("measuring the roof", () => {
  const h = (o: Partial<HouseSpec>): HouseSpec => ({ ...guessSpec({}), ...o });
  it("works the area out from the walls, the overhangs and the pitch", () => {
    // semi, pointed ends, steep: one free end gets a verge; (7 + 0.2) × (8 + 0.6) / cos 45°
    expect(roofArea(h({ form: "semi", roof: "gable", pitch: "steep" }), { length: 7, depth: 8 })).toBe(88);
    // detached, sloped all round, medium: eaves all round; (10 + 0.6) × (8 + 0.6) / cos 35°
    expect(roofArea(h({ form: "detached", roof: "hip", pitch: "medium" }), { length: 10, depth: 8 })).toBe(111);
    // mid-terrace: both ends against next door
    expect(roofArea(h({ form: "terrace", pitch: "steep" }), { length: 5, depth: 7 })).toBe(54);
    // steeper roof, more roof
    const w = { length: 9, depth: 7 };
    expect(roofArea(h({ pitch: "shallow" }), w)).toBeLessThan(roofArea(h({ pitch: "medium" }), w));
    expect(roofArea(h({ pitch: "medium" }), w)).toBeLessThan(roofArea(h({ pitch: "steep" }), w));
  });
  it("gives a typical home about the typical roof sizes the quote page uses", () => {
    expect(roofArea(h({ form: "semi" }), DEFAULT_SIZE.semi)).toBeGreaterThan(75);
    expect(roofArea(h({ form: "semi" }), DEFAULT_SIZE.semi)).toBeLessThan(95);
    expect(roofArea(h({ form: "detached" }), DEFAULT_SIZE.detached)).toBeGreaterThan(110);
    expect(roofArea(h({ form: "detached" }), DEFAULT_SIZE.detached)).toBeLessThan(140);
  });
  it("slates default steep, tiles medium", () => {
    expect(pitchOf({ kind: "slate" })).toBe("steep");
    expect(pitchOf({ kind: "tile" })).toBe("medium");
    expect(pitchDeg({ kind: "tile", pitch: "shallow" })).toBe(25);
  });
  it("reads metres or paced steps, and refuses silly walls", () => {
    expect(wallMetres("7.5", "m", "length")).toBe(7.5);
    expect(wallMetres("7,5", "m", "length")).toBe(7.5);
    expect(wallMetres("10", "steps", "length")).toBe(7.5);
    expect(wallMetres("2", "m", "length")).toBeNull();
    expect(wallMetres("25", "m", "depth")).toBeNull();
    expect(wallMetres("abc", "m", "length")).toBeNull();
    expect(wallMetres("", "m", "length")).toBeNull();
  });
  it("draws their measured walls, or a typical home scaled to a roof measured from the air", () => {
    expect(sizeOf(h({ size: { length: 8, depth: 6 } }), 300)).toEqual({ length: 8, depth: 6 });
    expect(sizeOf(h({ form: "semi" }))).toEqual(DEFAULT_SIZE.semi);
    const big = sizeOf(h({ form: "semi" }), 170);
    expect(Math.abs(roofArea(h({ form: "semi" }), big) - 170)).toBeLessThan(6); // walls rounded to 10 cm
  });
  it("only takes sensible measurements", () => {
    expect(HouseSpec.safeParse(h({ size: { length: 8, depth: 6 } })).success).toBe(true);
    expect(HouseSpec.safeParse(h({ size: { length: 80, depth: 6 } })).success).toBe(false);
    expect(HouseSpec.safeParse(h({ size: { length: 8, depth: 1 } })).success).toBe(false);
    expect(HouseSpec.safeParse({ ...h({}), pitch: "vertical" }).success).toBe(false);
  });
  it("tells the roofer the measurements", () => {
    expect(houseLine(h({ form: "semi", size: { length: 7, depth: 8 }, pitch: "steep" }))).toMatch(/measured 7 × 8 m, steep roof: about 88 m²$/);
  });
});

describe("solar panels", () => {
  const semi = guessSpec({ propertyType: "semi" });
  const det = guessSpec({ propertyType: "detached" });
  const count = (l: ReturnType<typeof panelLayout>) => l.rows.reduce((n, r) => n + r.us.length, 0);
  it("counts panels from the system size, as the quote page does", () => {
    expect([3, 4, 6].map(panelsFor)).toEqual([8, 10, 15]);
  });
  it("fits a typical semi's 4 kW on the front, in two even rows", () => {
    const l = panelLayout(semi, 10);
    expect(l).toMatchObject({ side: "front", wanted: 10, fit: 10 });
    expect(l.rows.map((r) => r.us.length)).toEqual([5, 5]);
    expect(count(l)).toBe(10);
  });
  it("goes on the back when that's the sunny side", () => {
    expect(panelLayout({ ...semi, sun: "back" }, 8).side).toBe("back");
  });
  it("says how many fit when they don't all fit", () => {
    const l = panelLayout(semi, 15);
    expect(l.fit).toBe(10);
    expect(count(l)).toBe(10);
    expect(panelLayout({ ...semi, kind: "tile", size: { length: 6, depth: 7 } }, 10).fit).toBe(8);
  });
  it("keeps the panels on the roof: clear of the ends, next door, the ridge and the gutter", () => {
    for (const h of [semi, det, { ...det, roof: "hip" as const }, guessSpec({ propertyType: "tenement" }), guessSpec({ propertyType: "bungalow" })]) {
      const { length: W, depth: D } = sizeOf(h);
      const L = (D / 2 + 0.3) / Math.cos((pitchDeg(h) * Math.PI) / 180);
      for (const r of panelLayout(h, 15).rows) {
        expect(r.sd).toBeGreaterThanOrEqual(0.5);
        expect(r.sd + PANEL.h).toBeLessThanOrEqual(L - 0.4 + 1e-6);
        for (const u of r.us) {
          expect(u - PANEL.w / 2).toBeGreaterThan(-W / 2 - 0.3);
          expect(u + PANEL.w / 2).toBeLessThan(h.form === "semi" || h.form === "terrace" ? W / 2 - 0.39 : W / 2 + 0.3);
        }
        r.us.slice(1).forEach((u, i) => expect(u - r.us[i]).toBeCloseTo(PANEL.w + PANEL.gap, 5)); // side by side, never overlapping
      }
    }
  });
  it("fits fewer up a roof that slopes all round (the top row is shorter)", () => {
    const l = panelLayout({ ...det, roof: "hip" }, 15);
    expect(l.rows[0].us.length).toBeGreaterThan(l.rows[1].us.length);
    expect(l.fit).toBeLessThan(panelLayout(det, 15).fit);
  });
  it("keeps clear of a chimney low on a shallow roof", () => {
    const shallow = { ...semi, pitch: "shallow" as const };
    const ch = chimneyX(shallow, sizeOf(shallow));
    const top = panelLayout(shallow, 10).rows.at(-1)!;
    expect(Math.max(...top.us) + PANEL.w / 2).toBeLessThanOrEqual(ch - 0.375 - 0.3 + 1e-6);
    expect(panelLayout({ ...shallow, chimney: false }, 10).fit).toBe(10);
    expect(panelLayout(shallow, 10).fit).toBe(9);
  });
  it("shows the fit in about 10 seconds: scaffold, brackets, rails, panels, wiring, scaffold down", () => {
    const st = stagesFor("tile", true, "solar");
    expect(st.map((x) => x.id)).toEqual(["today", "scaffold", "hooks", "rails", "panels", "wiring", "done"]);
    expect(totalTime(st)).toBeGreaterThanOrEqual(9);
    expect(totalTime(st)).toBeLessThanOrEqual(11);
    expect(st[2].text).toMatch(/tiles/);
    expect(captionAt(st.at(-1)!, totalTime(st))).toBe("Your solar panels");
    expect(stagesFor("slate", true).map((x) => x.id)).toContain("strip"); // a new roof is unchanged
  });
  it("tells the roofer the sunny side", () => {
    expect(houseLine({ ...semi, sun: "back" })).toMatch(/walls: white render · most sun on the back of the roof$/);
    expect(HouseSpec.safeParse({ ...semi, sun: "south" }).success).toBe(false);
  });
});
