// "See your new roof go on": a 3D model of a home like the customer's, built from a few taps (and their photo, for the
// wall colour), then a short timelapse of the job, step by step: a new roof, or solar panels going on. Pure: the shape,
// the colours, the panel layout and the steps live here so the page, the server and tests share them. The drawing itself
// is components/roof3d/scene.ts.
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

/** How steep the roof is: the label, and the angle used for the model and the roof area. */
export const PITCHES = [["shallow", "Shallow", 25], ["medium", "Medium", 35], ["steep", "Steep", 45]] as const;
export type Pitch = (typeof PITCHES)[number][0];
/** One ordinary walking step, for customers who pace out their walls instead of using a tape. */
export const STEP_M = 0.75;
/** The outside walls (metres) the customer can enter: along the front, and front to back. */
export const SIZE_LIMITS = { length: [3, 40], depth: [3, 20] } as const;

export const HouseSpec = z.object({
  form: z.enum(["detached", "semi", "terrace", "bungalow"]),
  storeys: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  roof: z.enum(["gable", "hip"]),
  chimney: z.boolean(),
  wall: z.enum(["white", "cream", "harl", "red-stone", "blond-stone", "red-brick", "buff-brick", "grey-block"]),
  wallFromPhoto: z.boolean().optional(), // the wall colour was matched from their photo
  kind: z.enum(["slate", "tile"]),
  colour: z.string().max(30), // the colour name from the quote page, e.g. "Blue-grey"
  pitch: z.enum(["shallow", "medium", "steep"]).optional(),
  // their own measurements of the outside walls, in metres (just their house, not next door's)
  size: z.object({ length: z.number().min(SIZE_LIMITS.length[0]).max(SIZE_LIMITS.length[1]), depth: z.number().min(SIZE_LIMITS.depth[0]).max(SIZE_LIMITS.depth[1]) }).optional(),
  sun: z.enum(["front", "back"]).optional(), // for solar panels: the side of the roof that gets the most sun (front = the street side)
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
export function stagesFor(kind: "slate" | "tile", chimney: boolean, job: Job = "roof"): Stage[] {
  if (job === "solar") return solarStages(kind);
  const s: Omit<Stage, "from" | "to">[] = [
    { id: "today", title: "Your home today", text: "The roof as it is now, worn and weathered." },
    SCAFFOLD_UP,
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
export type Job = "roof" | "solar";
const SCAFFOLD_UP: Omit<Stage, "from" | "to"> = { id: "scaffold", title: "Scaffold goes up", text: "The scaffold is built up from the ground: base plates, then upright tubes, with ledgers, transoms and boards added lift by lift. Guard rails, toe boards and a ladder finish the working platform at the gutter.",
  beats: [[0, "Scaffold: base plates down"], [0.1, "Scaffold: uprights, lift by lift"], [0.78, "Scaffold: boards at the gutter"], [0.88, "Scaffold: guard rails and ladder"]] };
/**
 * The steps of a solar panel fit, about 10 seconds in all. The installer confirms the system, where the panels go and
 * how they're fixed to this roof at the survey.
 */
function solarStages(kind: "slate" | "tile"): Stage[] {
  const cover = kind === "slate" ? "slates" : "tiles";
  const s: Omit<Stage, "from" | "to">[] = [
    { id: "today", title: "Your home today", text: "Your roof as it is now." },
    SCAFFOLD_UP,
    { id: "hooks", title: "Roof brackets fitted", text: `A few ${cover} at a time are lifted, brackets are fixed to the rafters underneath, and the roof is made watertight round each one.` },
    { id: "rails", title: "Rails fixed on", text: "Aluminium rails are bolted to the brackets, straight and level across the roof." },
    { id: "panels", title: "Panels clamped on", text: "The panels are clamped to the rails, row by row, from the bottom up." },
    { id: "wiring", title: "Wired up and tested", text: "Cables go through the roof to the inverter, usually in the loft, and the system is switched on and tested." },
    { id: "done", title: "Scaffold down, all tidied", text: "The scaffold is taken down from the top, the site is cleared, and your panels are ready to make electricity.",
      beats: [[0, "Scaffold coming down"], [0.75, "Your solar panels"]] },
  ];
  const len: Record<string, number> = { today: 0.8, scaffold: 1.8, hooks: 1.6, rails: 1.0, panels: 2.2, wiring: 1.0, done: 1.5 };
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

// ---------------- roof size ----------------

/** Walls of a typical home of each type (metres), when the customer hasn't measured theirs. */
export const DEFAULT_SIZE: Record<Form, { length: number; depth: number }> = {
  detached: { length: 10.5, depth: 8 }, semi: { length: 7, depth: 7.6 }, terrace: { length: 5.6, depth: 7.6 }, bungalow: { length: 11, depth: 8 },
};
export const pitchOf = (h: Pick<HouseSpec, "pitch" | "kind">): Pitch => h.pitch ?? (h.kind === "slate" ? "steep" : "medium");
export const pitchDeg = (h: Pick<HouseSpec, "pitch" | "kind">) => PITCHES.find((p) => p[0] === pitchOf(h))![2];
/** How many ends of the roof are free (not against next door): detached 2, semi 1, terraced 0. */
const freeEnds = (f: Form) => (f === "terrace" ? 0 : f === "semi" ? 1 : 2);
export const EAVES = 0.3; // roof overhang past the front and back walls (m)
export const VERGE = 0.2; // overhang past a pointed end (m)

/**
 * The area of their roof (m²) from the outside walls: the roof's plan (walls plus the overhangs) divided by the cosine
 * of the pitch. That holds for pointed-end and sloped-all-round roofs alike. Only their own part of a semi or terrace.
 */
export function roofArea(h: Pick<HouseSpec, "form" | "roof" | "pitch" | "kind">, size: { length: number; depth: number }) {
  const ends = freeEnds(h.form) * (h.roof === "hip" ? EAVES : VERGE);
  const plan = (size.length + ends) * (size.depth + 2 * EAVES);
  return Math.round(plan / Math.cos((pitchDeg(h) * Math.PI) / 180));
}
/**
 * The walls to draw: their own measurements; else, with a roof measured from the air, a typical home of their type
 * scaled to that roof's area; else a typical home of their type.
 */
export function sizeOf(h: HouseSpec, measuredM2?: number): { length: number; depth: number } {
  if (h.size) return h.size;
  const d = DEFAULT_SIZE[h.form];
  if (!measuredM2) return d;
  const k = Math.sqrt(measuredM2 / roofArea(h, d));
  const clamp = (x: number, [lo, hi]: readonly [number, number]) => Math.round(Math.min(hi, Math.max(lo, x)) * 10) / 10;
  return { length: clamp(d.length * k, SIZE_LIMITS.length), depth: clamp(d.depth * k, SIZE_LIMITS.depth) };
}
/** Metres from what they typed (metres or steps), or null if it's not a sensible wall length. */
export function wallMetres(text: string, unit: "m" | "steps", which: "length" | "depth"): number | null {
  const n = Number(text.trim().replace(",", "."));
  if (!text.trim() || !Number.isFinite(n)) return null;
  const m = Math.round((unit === "steps" ? n * STEP_M : n) * 10) / 10;
  const [lo, hi] = SIZE_LIMITS[which];
  return m >= lo && m <= hi ? m : null;
}

/** One line for the roofer, e.g. "Semi-detached · 2 floors · pointed-end roof · chimney · walls: white render (from their photo)". */
export function houseLine(h: HouseSpec) {
  const form = FORMS.find((f) => f[0] === h.form)![1];
  const wall = WALLS.find((w) => w[0] === h.wall)![1].toLowerCase();
  const size = h.size ? ` · measured ${h.size.length} × ${h.size.depth} m, ${pitchOf(h)} roof: about ${roofArea(h, h.size)} m²` : "";
  const sun = h.sun ? ` · most sun on the ${h.sun} of the roof` : "";
  return `${form} · ${h.storeys} floor${h.storeys === 1 ? "" : "s"} · ${h.roof === "gable" ? "pointed-end roof" : "roof sloped all round"} · ${h.chimney ? "chimney" : "no chimney"} · walls: ${wall}${h.wallFromPhoto ? " (from their photo)" : ""}${sun}${size}`;
}

/** Slate or tile, and the colour, from a quote's details line such as "Natural slate (Blue-grey)" or "Clay tile (Terracotta)". */
export function lookFromDetails(details: string): { kind: "slate" | "tile"; colour: string } {
  const kind = /\btiles?\b/i.test(details) ? "tile" : "slate";
  const colour = details.match(/\(([^)]{1,30})\)/)?.[1]?.trim() || (kind === "tile" ? "Terracotta" : "Blue-grey");
  return { kind, colour };
}

// ---------------- the chimney ----------------

export const CHIMNEY = { w: 0.75, d: 0.95 } as const; // along the ridge, and across it (m)
/** Where the chimney sits along the ridge (x, with the middle of their house at 0): a semi's or terrace's usually on the shared wall. */
export function chimneyX(h: Pick<HouseSpec, "form" | "roof">, size: { length: number; depth: number }) {
  const W = size.length;
  if (h.form === "semi") return W / 2 - 0.45;
  if (h.form === "terrace") return W / 2 - 0.4;
  return Math.max(-W / 2 + 0.9, (h.roof === "hip" ? -W / 2 + size.depth / 2 : -W / 2 - VERGE) + 0.7);
}

// ---------------- solar panels ----------------

/** A typical panel of about 400 W, fitted upright: across, up the slope, and the gap between panels (m). */
export const PANEL = { w: 1.13, h: 1.72, gap: 0.03 } as const;
/** About 2.5 panels for each kW, as on the quote page: 3 kW about 8, 4 kW about 10, 6 kW about 15. */
export const panelsFor = (kw: number) => Math.round(kw * 2.5);
/** Kept clear round the panels: up from the gutter edge, down from the ridge, in from the ends (and next door), and round a chimney. */
const KEEP = { eaves: 0.5, ridge: 0.4, side: 0.4, chimney: 0.3 } as const;

/**
 * Rows of panels on the sunny side of their roof, bottom row first. `sd` is how far up the slope (m, from the gutter
 * edge) a row's bottom edge is; `us` are the panels' centres along the roof (m, the middle of their house at 0). Only
 * their own part of a semi or terrace is used, with a margin at the shared wall. `fit` is how many of the panels they
 * want fit there: rows are kept even, and fuller at the bottom.
 */
export type PanelLayout = { side: "front" | "back"; wanted: number; fit: number; rows: { sd: number; us: number[] }[] };
export function panelLayout(h: HouseSpec, wanted: number): PanelLayout {
  const size = sizeOf(h);
  const W = size.length, pitch = (pitchDeg(h) * Math.PI) / 180;
  const half = size.depth / 2 + EAVES, L = half / Math.cos(pitch);
  const hip = h.roof === "hip";
  const partyL = h.form === "terrace", partyR = h.form === "terrace" || h.form === "semi";
  // the roof's ends at slope distance sd: a shared wall, a hip line coming in, or a verge
  const left = (sd: number) => (partyL ? -W / 2 : hip ? -W / 2 - EAVES + (sd / L) * half : -W / 2 - VERGE);
  const right = (sd: number) => (partyR ? W / 2 : hip ? W / 2 + EAVES - (sd / L) * half : W / 2 + VERGE);
  // the chimney comes down the slope from the ridge
  const chX = chimneyX(h, size), chimneyFrom = L - CHIMNEY.d / 2 / Math.cos(pitch) - KEEP.chimney;
  const cap: { sd: number; lo: number; hi: number; n: number }[] = [];
  for (let sd = KEEP.eaves; sd + PANEL.h <= L - KEEP.ridge + 1e-9; sd += PANEL.h + PANEL.gap) {
    const top = sd + PANEL.h; // on a hip roof the row is narrowest at its top
    let lo = left(top) + KEEP.side, hi = right(top) - KEEP.side;
    if (h.chimney && top > chimneyFrom) {
      const a = chX - CHIMNEY.w / 2 - KEEP.chimney, b = chX + CHIMNEY.w / 2 + KEEP.chimney;
      if (b > lo && a < hi) { if (a - lo >= hi - b) hi = Math.min(hi, a); else lo = Math.max(lo, b); }
    }
    cap.push({ sd, lo, hi, n: Math.max(0, Math.floor((hi - lo + PANEL.gap) / (PANEL.w + PANEL.gap))) });
  }
  // as few rows as will take them, then shared out evenly, one at a time from the bottom
  let r = 0, room = 0;
  while (r < cap.length && room < wanted) room += cap[r++].n;
  const fit = Math.min(wanted, room);
  const give = cap.slice(0, r).map(() => 0);
  for (let todo = fit; todo > 0;) for (let i = 0; i < give.length && todo > 0; i++) if (give[i] < cap[i].n) { give[i]++; todo--; }
  const rows = give.map((n, i) => {
    const mid = (cap[i].lo + cap[i].hi) / 2;
    return { sd: cap[i].sd, us: Array.from({ length: n }, (_, j) => Math.round((mid + (j - (n - 1) / 2) * (PANEL.w + PANEL.gap)) * 1000) / 1000) };
  }).filter((x) => x.us.length);
  return { side: h.sun ?? "front", wanted, fit, rows };
}
