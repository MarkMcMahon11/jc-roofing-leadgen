// "See your new roof go on": a 3D model of a home like the customer's, built from a few taps (and their photo, for the
// wall colour), then a short timelapse of the new roof going on, step by step. Pure: the shape, the colours and the
// steps live here so the page, the server and tests share them. The drawing itself is components/roof3d/RoofScene.tsx.
import { z } from "zod";

export const FORMS = [["detached", "Detached"], ["semi", "Semi-detached"], ["terrace", "Terraced"], ["bungalow", "Bungalow"]] as const;
export const ROOFS = [["gable", "Pointed ends", "Triangle walls at the ends"], ["hip", "Sloped all round", "Slopes on all 4 sides"]] as const;
export type Form = (typeof FORMS)[number][0];
export type RoofShape = (typeof ROOFS)[number][0];

/** Common outside walls round here, to snap a photo's colour to something that looks right on a model. */
export const WALLS = [
  ["white", "White render", "#ece8df"], ["cream", "Cream render", "#e3d5b0"], ["harl", "Grey roughcast", "#b8b4aa"],
  ["red-stone", "Red sandstone", "#a2563d"], ["blond-stone", "Blond sandstone", "#c7aa80"], ["red-brick", "Red brick", "#97492f"],
  ["buff-brick", "Buff brick", "#c6a374"], ["grey-block", "Grey stone", "#8d8c86"],
] as const;
export type Wall = (typeof WALLS)[number][0];

export const HouseSpec = z.object({
  form: z.enum(["detached", "semi", "terrace", "bungalow"]),
  storeys: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  roof: z.enum(["gable", "hip"]),
  chimney: z.boolean(),
  wall: z.enum(["white", "cream", "harl", "red-stone", "blond-stone", "red-brick", "buff-brick", "grey-block"]),
  wallFromPhoto: z.boolean().optional(), // the wall colour was matched from their photo
  kind: z.enum(["slate", "tile"]),
  colour: z.string().max(30), // the colour name from the quote page, e.g. "Blue-grey"
});
export type HouseSpec = z.infer<typeof HouseSpec>;

/** A first guess from the quote page answers: property type, and the material and colour they picked. */
export function guessSpec(o: { propertyType?: string; kind?: "slate" | "tile"; colour?: string }): HouseSpec {
  const form: Form = o.propertyType === "bungalow" ? "bungalow" : o.propertyType === "semi" ? "semi" : o.propertyType === "tenement" ? "terrace" : "detached";
  return {
    form, storeys: form === "bungalow" ? 1 : o.propertyType === "tenement" ? 3 : 2, roof: "gable", chimney: true, wall: "white",
    kind: o.kind ?? "slate", colour: o.colour || (o.kind === "tile" ? "Terracotta" : "Blue-grey"),
  };
}

const COLOUR_HEX: Record<string, string> = {
  "blue-grey": "#4f5964", charcoal: "#34383d", heather: "#5d5463", purple: "#5b4b60", green: "#56634f", "blue-black": "#2c3139",
  "natural grey": "#6d7277", brown: "#6c4b36", terracotta: "#b4572f", "slate blue": "#4d5c6d", grey: "#6e7174", red: "#9a3d2c", black: "#26282b",
};
/** The roof colour for a colour name from the quote page; anything unknown gets a sensible slate or tile colour. */
export const roofHex = (colour: string, kind: "slate" | "tile") => COLOUR_HEX[colour.trim().toLowerCase()] ?? (kind === "tile" ? "#a5532f" : "#4f5964");
export const wallHex = (w: Wall) => WALLS.find((x) => x[0] === w)![2];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/**
 * The wall colour from a photo of the house: the middle band of the picture (above the garden, below the roof and sky),
 * averaged without the darkest and brightest pixels (windows, shadows, glare), snapped to the nearest common finish.
 * `px` is RGBA bytes, `w` × `h`.
 */
export function wallFromPixels(px: Uint8ClampedArray | Uint8Array, w: number, h: number): Wall {
  const pick: number[][] = [];
  for (let y = Math.floor(h * 0.45); y < Math.floor(h * 0.8); y += 2) {
    for (let x = Math.floor(w * 0.15); x < Math.floor(w * 0.85); x += 2) {
      const i = (y * w + x) * 4;
      const l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      if (l > 40 && l < 245) pick.push([px[i], px[i + 1], px[i + 2], l]);
    }
  }
  if (!pick.length) return "white";
  pick.sort((a, b) => a[3] - b[3]);
  const mid = pick.slice(Math.floor(pick.length * 0.2), Math.ceil(pick.length * 0.8)); // the middle 60% by brightness
  const avg = [0, 1, 2].map((c) => mid.reduce((s, p) => s + p[c], 0) / mid.length);
  let best: Wall = "white";
  let d = Infinity;
  for (const [id, , hex] of WALLS) {
    const [r, g, b] = rgb(hex);
    const dist = (avg[0] - r) ** 2 * 0.3 + (avg[1] - g) ** 2 * 0.59 + (avg[2] - b) ** 2 * 0.11;
    if (dist < d) { d = dist; best = id; }
  }
  return best;
}

/** One step of the timelapse: when it runs (seconds), its caption, and what happens, in plain words. */
export type Stage = { id: string; from: number; to: number; title: string; text: string; beats?: [number, string][] }; // beats: [share of the step, what's happening]

/**
 * The steps of a re-roof, in order, about 9 seconds in all. Slates in Scotland usually go straight onto timber sarking
 * boards; tiles hang on battens. Every roof is different: the roofer confirms what this one needs at the inspection.
 */
export function stagesFor(kind: "slate" | "tile", chimney: boolean): Stage[] {
  const s: Omit<Stage, "from" | "to">[] = [
    { id: "today", title: "Your home today", text: "The roof as it is now, worn and weathered." },
    { id: "scaffold", title: "Scaffold goes up", text: "The scaffold is built up from the ground: base plates, then upright tubes, with ledgers, transoms and boards added lift by lift. Guard rails, toe boards and a ladder finish the working platform at the gutter.",
      beats: [[0, "Scaffold: base plates down"], [0.1, "Scaffold: uprights, lift by lift"], [0.78, "Scaffold: boards at the gutter"], [0.88, "Scaffold: guard rails and ladder"]] },
    { id: "strip", title: "Old roof stripped", text: `The old ${kind === "slate" ? "slates" : "tiles"} and felt come off. Usually a section at a time, covered over at night.` },
    { id: "timber", title: "Timbers checked", text: kind === "slate" ? "Rafters and sarking boards are checked, and any rotten or broken timber replaced." : "Rafters are checked, and any rotten or broken timber replaced." },
    { id: "membrane", title: "Breathable membrane", text: "A breathable membrane goes over the timbers. It keeps the rain out and lets the roof space breathe." },
    ...(kind === "tile" ? [{ id: "battens", title: "New battens", text: "Treated timber battens are fixed across the roof, spaced for the new tiles." }] : []),
    { id: "cover", title: kind === "slate" ? "New slates nailed on" : "New tiles hung", text: kind === "slate" ? "New slates are nailed on course by course, from the gutter up to the top." : "New tiles are hung and fixed row by row, from the gutter up to the top." },
    { id: "ridge", title: chimney ? "Ridge and lead flashing" : "Ridge finished", text: chimney ? "Ridge tiles are fixed along the top, and new lead flashing seals round the chimney." : "Ridge tiles are fixed along the top to seal it." },
    { id: "done", title: "Scaffold down, all tidied", text: "The scaffold is taken down from the top, the site is cleared, and your new roof is done.",
      beats: [[0, "Scaffold coming down"], [0.75, "Your new roof"]] },
  ];
  const len: Record<string, number> = { today: 0.8, scaffold: 1.8, strip: 1.2, timber: 0.6, membrane: 0.7, battens: 0.7, cover: 2.0, ridge: 0.7, done: 1.5 };
  let t = 0;
  return s.map((x) => { const from = t; t += len[x.id]; return { ...x, from, to: t }; });
}
export const totalTime = (st: Stage[]) => st[st.length - 1].to;
/** The caption for time t: what's happening right now (a step's beat, or else its title). */
export const captionAt = (s: Stage, t: number) => s.beats?.filter(([k]) => progressOf(s, t) >= k).pop()?.[1] ?? s.title;
/** Which step is showing at time t (seconds). */
export const stageAt = (st: Stage[], t: number) => st.find((s) => t < s.to) ?? st[st.length - 1];
/** How far through a step we are at time t: 0 before it, 1 after it. */
export const progressOf = (s: Stage | undefined, t: number) => (!s ? 0 : t <= s.from ? 0 : t >= s.to ? 1 : (t - s.from) / (s.to - s.from));

/** One line for the roofer, e.g. "Semi-detached · 2 floors · pointed-end roof · chimney · walls: white render (from their photo)". */
export function houseLine(h: HouseSpec) {
  const form = FORMS.find((f) => f[0] === h.form)![1];
  const wall = WALLS.find((w) => w[0] === h.wall)![1].toLowerCase();
  return `${form} · ${h.storeys} floor${h.storeys === 1 ? "" : "s"} · ${h.roof === "gable" ? "pointed-end roof" : "roof sloped all round"} · ${h.chimney ? "chimney" : "no chimney"} · walls: ${wall}${h.wallFromPhoto ? " (from their photo)" : ""}`;
}

/** Slate or tile, and the colour, from a quote's details line such as "Natural slate (Blue-grey)" or "Clay tile (Terracotta)". */
export function lookFromDetails(details: string): { kind: "slate" | "tile"; colour: string } {
  const kind = /\btiles?\b/i.test(details) ? "tile" : "slate";
  const colour = details.match(/\(([^)]{1,30})\)/)?.[1]?.trim() || (kind === "tile" ? "Terracotta" : "Blue-grey");
  return { kind, colour };
}
