// Scaffold take-off: from the house's size and eaves height to every scaffold part by name (tubes by length, couplers,
// boards, base plates, ladder, guard rails, brick guards), the order it goes up, and the safety rules for the crew.
// It's an estimate to help the roofing company prepare and check the scaffolder's quote: the scaffold company's own
// design (a TG20 compliance sheet or a bespoke design) is the final word. Pure and safe in the browser.
import { z } from "zod";
import { EAVES } from "../roof3d";
import type { TakeoffInput } from "./takeoff";

export const BAY = 2.0; // metres between pairs of uprights along the wall
export const LIFT = 2.0; // metres between lifts
const GAP = 0.3; // inner uprights this far off the wall
const BOARD_W = 0.225; // a scaffold board is 225 mm wide
const BOARD_L = 3.9; // 13 ft boards
const BOARD_COVER = 3.6; // what each board covers along the run once they're lapped over the transoms
/** Tube lengths the yard stocks (m, with the feet a scaffolder calls them by). */
export const TUBES = [[6.4, "21 ft"], [4.9, "16 ft"], [3.9, "13 ft"], [3.0, "10 ft"], [2.4, "8 ft"], [1.8, "6 ft"], [1.5, "5 ft"], [1.2, "4 ft"]] as const;

/** What the roofer enters (metres, degrees). The first five match the roof take-off, so they're filled in from it. */
export const ScaffoldInput = z.object({
  length: z.number().min(3).max(60), // outside walls along the ridge
  depth: z.number().min(3).max(25), // outside walls front to back
  roof: z.enum(["gable", "hip"]),
  pitch: z.number().int().min(15).max(60),
  ends: z.union([z.literal(0), z.literal(1), z.literal(2)]), // open ends: 2 detached, 1 semi or end terrace, 0 mid-terrace
  eaves: z.number().min(2).max(15), // ground to the gutter
  boards: z.union([z.literal(4), z.literal(5)]), // platform width in boards
  gableLifts: z.boolean(), // stepped lifts up the pointed ends, to reach the verges
  pavement: z.boolean(), // stands on the pavement or road: permit, barriers and lights
});
export type ScaffoldInput = z.infer<typeof ScaffoldInput>;

export const EAVES_FOR_STOREYS = { 1: 2.5, 2: 5.2, 3: 7.9 } as const;

export function defaultScaffold(t?: Pick<TakeoffInput, "length" | "depth" | "roof" | "pitch" | "ends">, storeys: 1 | 2 | 3 = 2): ScaffoldInput {
  const roof = t?.roof ?? "gable";
  const ends = t?.ends ?? 2;
  return { length: t?.length ?? 9, depth: t?.depth ?? 7.5, roof, pitch: t?.pitch ?? 40, ends, eaves: EAVES_FOR_STOREYS[storeys], boards: 5, gableLifts: roof === "gable" && ends > 0, pavement: false };
}

export type PartGroup = "Tubes" | "Fittings" | "Boards" | "Base" | "Access" | "Safety" | "Pavement";
export type ScaffoldPart = { group: PartGroup; name: string; qty: number; unit: string; why: string };
export type ScaffoldPlan = {
  summary: { platform: number; lifts: number; bays: number; uprights: number; runs: string[]; gableLifts: number; tubeMetres: number };
  parts: ScaffoldPart[];
  steps: string[];
  safety: string[];
};

const r1 = (x: number) => Math.round(x * 10) / 10;

/** The pieces of tube a run of this length needs: full 21 ft tubes, then the shortest tube that covers what's left. */
export function cutTubes(len: number): number[] {
  const out: number[] = [];
  let left = r1(len);
  while (left > TUBES[0][0]) { out.push(TUBES[0][0]); left = r1(left - TUBES[0][0] + 0.3); } // 300 mm overlap at each joint
  out.push([...TUBES].reverse().find(([l]) => l >= left)?.[0] ?? TUBES[0][0]);
  return out;
}

type Run = { name: string; len: number; own: number; // own = uprights pairs this run adds (an end run shares its corners)
  bays: number; ledgerLifts: { len: number; pairs: number }[]; boarded: { len: number; stopEnds: number }[]; heights: number[] };

export function scaffoldPlan(v: ScaffoldInput): ScaffoldPlan {
  const width = v.boards * BOARD_W + 0.075; // inner to outer uprights
  const transom = v.boards === 5 ? 1.8 : 1.5;
  const platform = r1(Math.max(1.5, v.eaves - 0.5)); // the working platform, just under the gutter
  const top = r1(v.eaves + 1.0); // uprights rise past the gutter to hold the eaves guard rail and brick guards
  const levels: number[] = [];
  for (let y = LIFT; y < platform - 0.4; y += LIFT) levels.push(y);
  levels.push(platform);
  const runs: Run[] = [];

  // Front and back: along the whole length, carried past each open end so the end runs tie into them.
  const fbLen = r1(v.length + v.ends * (GAP + width));
  const fbBays = Math.ceil(fbLen / BAY);
  for (const name of ["Front", "Back"]) {
    runs.push({ name, len: fbLen, own: fbBays + 1, bays: fbBays, heights: Array(fbBays + 1).fill(top), ledgerLifts: levels.map(() => ({ len: fbLen, pairs: fbBays + 1 })), boarded: [{ len: fbLen, stopEnds: 2 - v.ends }] });
  }
  // Each open end: between the front and back runs (their corner uprights are shared).
  const span = r1(v.depth + 2 * GAP);
  const endBays = Math.ceil(span / BAY);
  const rise = v.roof === "gable" ? ((v.depth + 2 * EAVES) / 2) * Math.tan((v.pitch * Math.PI) / 180) : 0;
  let gableLifts = 0;
  for (let e = 0; e < v.ends; e++) {
    const pos = Array.from({ length: endBays - 1 }, (_, k) => -span / 2 + ((k + 1) * span) / endBays); // offsets from the middle
    const heights = pos.map(() => top);
    const ledgerLifts = levels.map(() => ({ len: span, pairs: endBays - 1 }));
    const boarded = [{ len: span, stopEnds: 0 }];
    if (v.roof === "gable" && v.gableLifts) {
      // Stepped lifts up the pointed end: a lift is boarded wherever the verge is still above it.
      for (let k = 1; ; k++) {
        const need = k * LIFT;
        const reach = pos.filter((x) => rise * (1 - (2 * Math.abs(x)) / span) >= need);
        if (reach.length < 2) break;
        const len = r1(Math.max(...reach) - Math.min(...reach) + BAY);
        ledgerLifts.push({ len, pairs: reach.length });
        boarded.push({ len, stopEnds: 2 });
        pos.forEach((x, i) => { if (reach.includes(x)) heights[i] = r1(platform + k * LIFT + 1.0); });
        gableLifts++;
      }
    }
    runs.push({ name: e === 0 ? "End" : "Other end", len: span, own: endBays - 1, bays: endBays, heights, ledgerLifts, boarded });
  }

  const tubes = new Map<number, { n: number; uses: Map<string, number> }>();
  const addTube = (len: number, use: string, times = 1) => {
    if (times <= 0) return;
    for (const piece of cutTubes(len)) {
      const t = tubes.get(piece) ?? { n: 0, uses: new Map() };
      t.n += times;
      t.uses.set(use, (t.uses.get(use) ?? 0) + times);
      tubes.set(piece, t);
    }
  };
  const count = { double: 0, putlog: 0, swivel: 0, sleeve: 0, boards: 0, toe: 0, braces: 0, ledgerBraces: 0, ties: 0, guardM: 0, stopEnds: 0 };
  const joints = (len: number) => cutTubes(len).length - 1;
  let uprights = 0, bays = 0;
  for (const r of runs) {
    bays += r.bays;
    for (const h of r.heights) { addTube(h, "uprights", 2); count.sleeve += 2 * joints(h); uprights += 2; }
    for (const l of r.ledgerLifts) {
      addTube(l.len, "ledgers", 2);
      count.sleeve += 2 * joints(l.len);
      count.double += 2 * l.pairs + (r.own < r.bays + 1 ? 4 : 0); // a ledger meets every upright; an end run's ledgers also meet the corner uprights
      addTube(transom, "transoms", l.pairs);
      count.putlog += 2 * l.pairs;
      const b = Math.max(1, Math.ceil(l.len / BAY / 6)); // a façade brace in every lift, at least one per 6 bays
      count.braces += b;
      const lb = Math.ceil(l.pairs / 2); // ledger braces at every other pair of uprights
      count.ledgerBraces += lb;
    }
    for (const b of r.boarded) {
      const bays = Math.ceil(b.len / BAY);
      addTube(transom, "board transoms (boards need holding up every 1.2 m)", bays);
      count.putlog += 2 * bays;
      count.boards += v.boards * Math.ceil(b.len / BOARD_COVER);
      count.toe += Math.ceil(b.len / BOARD_COVER) + b.stopEnds;
      addTube(b.len, "guard rails", 2);
      count.sleeve += 2 * joints(b.len);
      count.double += 2 * (bays + 1);
      count.guardM += b.len + b.stopEnds * width;
      count.stopEnds += b.stopEnds;
    }
    count.ties += Math.max(2, Math.ceil(r.len / 4)) * Math.max(1, Math.ceil(levels.length / 2)); // about every 4 m along, every other lift
  }
  addTube(4.9, "façade braces", count.braces);
  addTube(3.0, "ledger braces", count.ledgerBraces);
  addTube(transom, "guard rails across the stop ends", count.stopEnds * 2);
  addTube(1.5, "tie tubes", count.ties);
  count.swivel = 2 * count.braces + 2 * count.ledgerBraces;
  count.double += count.stopEnds * 4 + count.ties * 2;

  const parts: ScaffoldPart[] = [];
  const add = (group: PartGroup, name: string, qty: number, unit: string, why: string) => { if (qty > 0) parts.push({ group, name, qty, unit, why }); };
  let tubeMetres = 0;
  for (const [len, ft] of TUBES) {
    const t = tubes.get(len);
    if (!t) continue;
    tubeMetres += t.n * len;
    add("Tubes", `Scaffold tube ${len} m (${ft})`, t.n, "tube", [...t.uses].map(([u, n]) => `${n} ${u}`).join(", "));
  }
  add("Fittings", "Double couplers (right-angle)", count.double, "coupler", "Ledgers and guard rails to the uprights, tie tubes and stop ends");
  add("Fittings", "Putlog couplers (single)", count.putlog, "coupler", "Transoms to the ledgers: 2 each");
  add("Fittings", "Swivel couplers", count.swivel, "coupler", "Façade and ledger braces: 2 each");
  add("Fittings", "Sleeve couplers", count.sleeve, "coupler", "Joining tubes end to end");
  add("Boards", `Scaffold boards ${BOARD_L} m (13 ft)`, count.boards, "board", `${v.boards} boards wide on every working platform${gableLifts ? ", including the gable lifts" : ""}`);
  add("Boards", `Toe boards ${BOARD_L} m`, count.toe, "board", "150 mm boards on edge along the outside and the stop ends");
  add("Boards", "Toe board clips", count.toe * 2, "clip", "2 a toe board");
  const ground = runs.reduce((s, r) => s + 2 * r.own, 0);
  add("Base", "Base plates", ground, "plate", "One under every upright");
  add("Base", "Sole boards", ground, "board", "Under every base plate: spreads the load on soil, tarmac or slabs");
  const ladders = platform > 6 ? Math.ceil(platform / 4) : 1;
  add("Access", `Ladder, at least ${r1(Math.min(platform, 4) + 1.05)} m`, ladders, "ladder", ladders > 1 ? `One a flight of about 4 m, with a boarded landing at each lift, reaching 1 m above each landing` : `Reaches the ${platform} m platform and 1 m above it`);
  add("Access", "Self-closing ladder gate", ladders, "gate", "Where the ladder comes onto each platform");
  add("Access", "Ladder ties (lashings)", ladders * 2, "tie", "Top and bottom of each ladder");
  add("Safety", "Ties into the building (ring bolts or through ties)", count.ties, "tie", "A starting estimate: about one every 4 m along, on every other lift. The scaffolder's design sets the real pattern");
  add("Safety", "Brick guards or debris netting", Math.ceil(count.guardM), "m", "Along every open edge of the working platforms, so nothing falls off");
  add("Safety", "Scaffold tag and holder", ladders, "tag", "At every way up: green \"safe to use\" after each inspection");
  add("Safety", "\"Scaffold incomplete: do not use\" sign", 2, "sign", "Up while it's being built or taken down");
  if (v.pavement) {
    const front = runs[0];
    add("Pavement", "Pedestrian barriers (2 m sections)", Math.ceil(front.len / 2) + 2, "barrier", "Along the front and round the ends of the scaffold");
    add("Pavement", "Scaffold lights", Math.max(2, Math.ceil(front.len / 6) + 1), "light", "At each corner and along the front: lit at night");
    add("Pavement", "Upright padding (head height)", 2 * front.own, "pad", "Every upright people walk past");
    add("Pavement", "Scaffold permit from the council", 1, "permit", "Needed before anything stands on a pavement or road");
  }

  const steps = [
    "Before it goes up: check for overhead power lines and anything in the way, get a permit if it stands on the pavement, and have the neighbours' agreement if it crosses their frontage or garden.",
    `Set out the uprights ${BAY} m apart along the walls, the inner line about ${GAP * 1000} mm off the wall and the outer line ${r1(width)} m out (${v.boards} boards).`,
    "Sole boards and base plates down on firm, level ground.",
    `Uprights up, with ledgers and transoms at every ${LIFT} m lift${levels.length > 1 ? ` (${levels.length} lifts to the platform at ${platform} m)` : ` to the platform at ${platform} m`}. Join tubes with sleeve couplers, staggering the joints.`,
    "Façade braces in every lift and ledger braces at every other pair of uprights, as you go up.",
    "Tie into the building as you go, about every 4 m along on every other lift: never leave a lift untied.",
    `Working platform just under the gutter at ${platform} m: fully boarded with the extra transoms, guard rail at 950 mm, a middle rail, toe boards and brick guards. Uprights rise to ${top} m to protect the eaves.`,
    ...(gableLifts ? [`Stepped lifts up ${v.ends === 2 ? "both pointed ends" : "the pointed end"} (${gableLifts} more lift${gableLifts === 1 ? "" : "s"}) so the verges can be reached, each boarded with guard rails and stop ends.`] : []),
    "Ladder tied at the top and bottom, 1 m above the platform, with a self-closing gate.",
    "The scaffolder inspects it, fills in the hand-over certificate and puts up the green tag. Record it in the app (Safety on the job): only then does the roof work start.",
    "While it's up: inspected at least every 7 days, after any change and after bad weather. Record each inspection.",
    "Taken down by the scaffolder, top lift first, in reverse order. Nothing is thrown off.",
  ];
  const safety = [
    "Nobody goes on the scaffold without a green \"safe to use\" tag. It's inspected before first use, at least every 7 days, after any change and after storms (Work at Height Regulations 2005).",
    "Only the scaffold company puts up, changes or takes down the scaffold. Never remove a tie, brace, board, guard rail or toe board: ask them.",
    "Guard rails at least 950 mm above the platform, a middle rail so there's no gap over 470 mm, toe boards at least 150 mm high.",
    "Brick guards or netting wherever slates, tiles or tools could fall.",
    "Don't overload it: spread slates, tiles and battens along the boards. No pallets on the scaffold unless it was designed with a loading bay.",
    "Use the ladder, tied, with the gate shut behind you. Never climb the frame.",
    "Lower old slates and waste by chute or hoist, never throw them down.",
    "Stop work in high winds, lightning or ice. Check the weather on the job before going up.",
    "Hard hat, safety boots, gloves and hi-vis on site. Keep the platform tidy: trips cause falls.",
    ...(v.pavement ? ["Keep the public out: barriers round the base, padding on uprights at head height, lights on at night."] : []),
  ];
  return {
    summary: { platform, lifts: levels.length, bays, uprights, runs: runs.map((r) => `${r.name} ${r.len} m`), gableLifts, tubeMetres: Math.round(tubeMetres) },
    parts, steps, safety,
  };
}
