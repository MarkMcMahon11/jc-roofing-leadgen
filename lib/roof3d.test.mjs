// "See your new roof go on": roof size from the customer's measurements, the model's steps, and how many solar panels
// fit on the sunny side. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SIZE, HouseSpec, PANEL, captionAt, chimneyX, guessSpec, houseLine, panelLayout, panelsFor, pitchDeg, pitchOf, roofArea, sizeOf, stagesFor, totalTime, wallMetres } from "./roof3d.ts";

const h = (o) => ({ ...guessSpec({}), ...o });

test("roof area from the walls, the overhangs and the pitch", () => {
  // semi, pointed ends, steep: one free end gets a verge; (7 + 0.2) × (8 + 0.6) / cos 45°
  assert.equal(roofArea(h({ form: "semi", roof: "gable", pitch: "steep" }), { length: 7, depth: 8 }), 88);
  // detached, sloped all round, medium: (10 + 0.6) × (8 + 0.6) / cos 35°
  assert.equal(roofArea(h({ form: "detached", roof: "hip", pitch: "medium" }), { length: 10, depth: 8 }), 111);
  // mid-terrace: both ends against next door
  assert.equal(roofArea(h({ form: "terrace", pitch: "steep" }), { length: 5, depth: 7 }), 54);
  const w = { length: 9, depth: 7 };
  assert.ok(roofArea(h({ pitch: "shallow" }), w) < roofArea(h({ pitch: "medium" }), w));
  assert.ok(roofArea(h({ pitch: "medium" }), w) < roofArea(h({ pitch: "steep" }), w));
});

test("a typical home comes out near the typical roof sizes used for pricing", () => {
  const semi = roofArea(h({ form: "semi" }), DEFAULT_SIZE.semi), det = roofArea(h({ form: "detached" }), DEFAULT_SIZE.detached);
  assert.ok(semi > 75 && semi < 95, `semi ${semi}`);
  assert.ok(det > 110 && det < 140, `detached ${det}`);
});

test("slates start steep, tiles medium", () => {
  assert.equal(pitchOf({ kind: "slate" }), "steep");
  assert.equal(pitchOf({ kind: "tile" }), "medium");
});

test("walls in metres or paced steps; silly sizes refused", () => {
  assert.equal(wallMetres("7.5", "m", "length"), 7.5);
  assert.equal(wallMetres("7,5", "m", "length"), 7.5);
  assert.equal(wallMetres("10", "steps", "length"), 7.5);
  assert.equal(wallMetres("2", "m", "length"), null);
  assert.equal(wallMetres("25", "m", "depth"), null);
  assert.equal(wallMetres("abc", "m", "length"), null);
});

test("the model is drawn to their walls, or a typical home scaled to a roof measured from the air", () => {
  assert.deepEqual(sizeOf(h({ size: { length: 8, depth: 6 } }), 300), { length: 8, depth: 6 });
  assert.deepEqual(sizeOf(h({ form: "semi" })), DEFAULT_SIZE.semi);
  const big = sizeOf(h({ form: "semi" }), 170);
  assert.ok(Math.abs(roofArea(h({ form: "semi" }), big) - 170) < 6);
});

test("only sensible homes are accepted from the browser", () => {
  assert.equal(HouseSpec.safeParse(h({ size: { length: 8, depth: 6 } })).success, true);
  assert.equal(HouseSpec.safeParse(h({ size: { length: 80, depth: 6 } })).success, false);
  assert.equal(HouseSpec.safeParse({ ...h({}), pitch: "vertical" }).success, false);
  assert.equal(HouseSpec.safeParse({ ...h({}), colour: "x".repeat(40) }).success, false);
});

test("the office sees the shape and the measurements", () => {
  assert.match(houseLine(h({ form: "semi", size: { length: 7, depth: 8 }, pitch: "steep" })), /measured 7 × 8 m, steep roof: about 88 m²$/);
});

test("the timelapse lasts 5 to 10 seconds and ends on the finished roof", () => {
  for (const kind of ["slate", "tile"]) {
    const st = stagesFor(kind, true), t = totalTime(st);
    assert.ok(t >= 5 && t <= 10, `${kind} ${t}s`);
    assert.equal(captionAt(st.at(-1), t), "Your new roof");
  }
});

test("solar: panels from the system size, as the price does", () => {
  assert.deepEqual([3, 4, 6].map(panelsFor), [8, 10, 15]);
});

test("solar: a typical semi's 4 kW fits on the front in two even rows, or on the back", () => {
  const semi = guessSpec({ propertyType: "semi" });
  const l = panelLayout(semi, 10);
  assert.equal(l.fit, 10);
  assert.equal(l.side, "front");
  assert.deepEqual(l.rows.map((r) => r.us.length), [5, 5]);
  assert.equal(panelLayout({ ...semi, sun: "back" }, 10).side, "back");
});

test("solar: says how many fit when they don't all fit", () => {
  const semi = guessSpec({ propertyType: "semi" });
  assert.equal(panelLayout(semi, 15).fit, 10);
  const hip = { ...guessSpec({ propertyType: "detached" }), roof: "hip", kind: "tile", colour: "Grey" };
  const l = panelLayout(hip, 15);
  assert.equal(l.fit, 8);
  assert.ok(l.rows[0].us.length > l.rows[1].us.length, "shorter rows higher up a roof sloped all round");
});

test("solar: panels stay on the roof, clear of the edges, next door and the chimney", () => {
  for (const x of [guessSpec({ propertyType: "semi" }), guessSpec({ propertyType: "detached" }), { ...guessSpec({ propertyType: "detached" }), roof: "hip" }, guessSpec({ propertyType: "tenement" })]) {
    const { length: W, depth: D } = sizeOf(x);
    const L = (D / 2 + 0.3) / Math.cos((pitchDeg(x) * Math.PI) / 180);
    for (const r of panelLayout(x, 15).rows) {
      assert.ok(r.sd >= 0.5 && r.sd + PANEL.h <= L - 0.4 + 1e-6);
      for (const u of r.us) {
        assert.ok(u - PANEL.w / 2 > -W / 2 - 0.3);
        assert.ok(u + PANEL.w / 2 < (x.form === "semi" || x.form === "terrace" ? W / 2 - 0.39 : W / 2 + 0.3));
      }
    }
  }
  const shallow = { ...guessSpec({ propertyType: "semi" }), pitch: "shallow" };
  const top = panelLayout(shallow, 10).rows.at(-1);
  assert.ok(Math.max(...top.us) + PANEL.w / 2 <= chimneyX(shallow, sizeOf(shallow)) - 0.675 + 1e-6);
});

test("solar: the fit takes about 10 seconds and the office sees the sunny side", () => {
  const st = stagesFor("slate", true, "solar"), t = totalTime(st);
  assert.deepEqual(st.map((x) => x.id), ["today", "scaffold", "hooks", "rails", "panels", "wiring", "done"]);
  assert.ok(t >= 9 && t <= 11, `${t}s`);
  assert.equal(captionAt(st.at(-1), t), "Your solar panels");
  assert.match(houseLine({ ...guessSpec({ propertyType: "semi" }), sun: "back" }), /most sun on the back of the roof$/);
  assert.equal(HouseSpec.safeParse({ ...guessSpec({}), sun: "south" }).success, false);
});
