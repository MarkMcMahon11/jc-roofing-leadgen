import { describe, expect, it } from "vitest";
import {
  HouseSpec, WALLS, captionAt, guessSpec, houseLine, lookFromDetails, progressOf, roofHex, stageAt, stagesFor, totalTime, wallFromPixels, wallHex,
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
