// The logo assistant's brain: looks at an uploaded logo's pixels and works out how to show it on the company's header.
// Pure functions on RGBA pixel data (no browser APIs), so they're tested. Steps: find the background (transparent or a
// solid box), knock a solid box out, trim to the logo itself, measure its shape, and check it stands out against the
// header colour — if not, put it on a light or dark glass plate. Every decision comes with a plain-English note.

export type Pixels = { width: number; height: number; data: Uint8ClampedArray };
export type FitResult = {
  box: { x: number; y: number; w: number; h: number }; // the logo itself, after trimming
  knockout: [number, number, number] | null; // solid background colour removed (null = already transparent / kept)
  aspect: number;
  plate: "none" | "light" | "dark";
  notes: string[];
};

const lum = (r: number, g: number, b: number) => {
  const c = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
};
export const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
export const hexRgb = (hex: string): [number, number, number] => {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((x) => x + x).join("") : h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const near = (a: [number, number, number], r: number, g: number, b: number, tol: number) => Math.abs(a[0] - r) + Math.abs(a[1] - g) + Math.abs(a[2] - b) <= tol;

/** Work out how to fit a logo onto a header of colour `bar` (hex). Mutates `px` only to knock out a solid background. */
export function fitLogo(px: Pixels, bar: string): FitResult {
  const { width: W, height: H, data: d } = px;
  const notes: string[] = [];
  const at = (x: number, y: number) => (y * W + x) * 4;

  // 1. Background: look round the edge. Mostly see-through → transparent. One even colour → a box to knock out.
  const edge: number[] = [];
  const step = Math.max(1, Math.floor(Math.min(W, H) / 60));
  for (let x = 0; x < W; x += step) edge.push(at(x, 0), at(x, H - 1));
  for (let y = 0; y < H; y += step) edge.push(at(0, y), at(W - 1, y));
  const clear = edge.filter((i) => d[i + 3] < 24).length / edge.length;
  let knockout: [number, number, number] | null = null;
  if (clear < 0.6) {
    const solid = edge.filter((i) => d[i + 3] > 200);
    const avg = [0, 1, 2].map((k) => solid.reduce((s, i) => s + d[i + k], 0) / Math.max(1, solid.length)) as [number, number, number];
    const even = solid.filter((i) => near(avg, d[i], d[i + 1], d[i + 2], 36)).length / Math.max(1, solid.length);
    if (even > 0.85) {
      knockout = [Math.round(avg[0]), Math.round(avg[1]), Math.round(avg[2])];
      for (let i = 0; i < d.length; i += 4) {
        const diff = Math.abs(d[i] - knockout[0]) + Math.abs(d[i + 1] - knockout[1]) + Math.abs(d[i + 2] - knockout[2]);
        if (diff <= 30) d[i + 3] = 0; // the box itself
        else if (diff <= 60) d[i + 3] = Math.round(d[i + 3] * ((diff - 30) / 30)); // soft edge so the logo isn't jagged
      }
      const isWhite = knockout.every((v) => v > 235);
      notes.push(isWhite ? "Removed the white box around your logo so it sits on the glass." : "Removed the solid background colour around your logo.");
    } else notes.push("Kept your logo's background — it isn't one even colour, so it's part of the design.");
  }

  // 2. Trim to the logo itself (ignore near-invisible pixels)
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[at(x, y) + 3] > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return { box: { x: 0, y: 0, w: W, h: H }, knockout, aspect: W / H, plate: "light", notes: [...notes, "The image looks empty — try a different file."] };
  const box = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  if (box.w < W * 0.9 || box.h < H * 0.9) notes.push("Trimmed the empty space round the edges so your logo fills its spot.");

  // 3. Shape
  const aspect = box.w / box.h;
  notes.push(aspect >= 1.6 ? "It's a wide logo, so it gets a wide space next to your company name." : aspect <= 0.75 ? "It's a tall logo, so it's centred in a square badge." : "It's a square-ish logo, so it gets a square badge.");

  // 4. Contrast against the header (weighted by how solid each pixel is)
  let sum = 0, wsum = 0;
  for (let y = y0; y <= y1; y += Math.max(1, Math.floor(box.h / 120))) for (let x = x0; x <= x1; x += Math.max(1, Math.floor(box.w / 120))) {
    const i = at(x, y), a = d[i + 3] / 255;
    if (a > 0.2) { sum += lum(d[i], d[i + 1], d[i + 2]) * a; wsum += a; }
  }
  const logoL = wsum ? sum / wsum : 0.5;
  const barL = lum(...hexRgb(bar));
  const c = contrast(logoL, barL);
  let plate: FitResult["plate"] = "none";
  if (c < 3) {
    plate = logoL < 0.4 ? "light" : "dark";
    notes.push(plate === "light" ? "Your logo is dark and would disappear on your header colour, so it sits on a light glass plate." : "Your logo is light and would wash out on your header colour, so it sits on a dark glass plate.");
  } else notes.push("Your logo stands out well against your header colour, so it sits straight on the glass.");
  return { box, knockout, aspect, plate, notes };
}

/** Header tile size for a logo: square badge, or a wide strip (capped so the company name always fits). */
export function tileSize(aspect: number, scale = 1, height = 36) {
  const h = Math.round(height * scale);
  return aspect >= 1.6 ? { w: Math.min(Math.round(h * aspect), 168), h } : { w: h, h };
}
