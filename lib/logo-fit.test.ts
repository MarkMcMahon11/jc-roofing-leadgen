import { describe, expect, it } from "vitest";
import { contrast, fitLogo, hexRgb, tileSize } from "./logo-fit";

/** A W×H image filled with `bg` (RGBA), with a rectangle of `fg` at (x,y,w,h). */
function img(W: number, H: number, bg: number[], fg: number[], r: { x: number; y: number; w: number; h: number }) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const inside = x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
    data.set(inside ? fg : bg, (y * W + x) * 4);
  }
  return { width: W, height: H, data };
}
const ROOF_RED = "#b11017";

describe("logo assistant", () => {
  it("knocks out a white box, trims to the logo, and puts a dark logo on a light plate for a red header", () => {
    const px = img(200, 200, [255, 255, 255, 255], [20, 20, 20, 255], { x: 50, y: 60, w: 100, h: 80 });
    const f = fitLogo(px, ROOF_RED);
    expect(f.knockout).toEqual([255, 255, 255]);
    expect(f.box).toEqual({ x: 50, y: 60, w: 100, h: 80 });
    expect(f.plate).toBe("light");
    expect(f.notes.join(" ")).toMatch(/white box/);
    expect(px.data[3]).toBe(0); // the corner is now see-through
  });
  it("leaves a transparent white wordmark straight on the glass and gives it a wide space", () => {
    const px = img(400, 100, [0, 0, 0, 0], [255, 255, 255, 255], { x: 10, y: 30, w: 380, h: 40 });
    const f = fitLogo(px, ROOF_RED);
    expect(f.knockout).toBeNull();
    expect(f.plate).toBe("none");
    expect(f.aspect).toBeCloseTo(9.5, 1);
    expect(tileSize(f.aspect).w).toBe(168); // capped so the company name still fits
  });
  it("puts a light logo on a dark plate when the header is light", () => {
    const px = img(100, 100, [0, 0, 0, 0], [250, 250, 240, 255], { x: 20, y: 20, w: 60, h: 60 });
    expect(fitLogo(px, "#f1f5f9").plate).toBe("dark");
  });
  it("keeps a busy (photo-like) background instead of cutting it out", () => {
    const W = 60, H = 60, data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) data.set([(i * 37) % 256, (i * 91) % 256, (i * 53) % 256, 255], i * 4);
    expect(fitLogo({ width: W, height: H, data }, ROOF_RED).knockout).toBeNull();
  });
  it("measures contrast the WCAG way", () => {
    expect(contrast(1, 0)).toBeCloseTo(21, 0);
    expect(hexRgb("#b11017")).toEqual([177, 16, 23]);
    expect(tileSize(1)).toEqual({ w: 36, h: 36 });
  });
});
