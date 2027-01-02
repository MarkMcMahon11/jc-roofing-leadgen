import { describe, expect, it } from "vitest";
import { cutTubes, defaultScaffold, scaffoldPlan } from "./scaffold";

const qty = (p: ReturnType<typeof scaffoldPlan>, name: string) => p.parts.find((x) => x.name.startsWith(name))?.qty ?? 0;

describe("scaffold take-off", () => {
  it("cuts long runs into 21 ft tubes with a short one to finish", () => {
    expect(cutTubes(12)).toEqual([6.4, 6.4]);
    expect(cutTubes(5)).toEqual([6.4]);
    expect(cutTubes(2.2)).toEqual([2.4]);
  });

  it("a detached two-storey house: runs all round, platform under the gutter, one base plate per upright", () => {
    const p = scaffoldPlan({ ...defaultScaffold(), gableLifts: false });
    expect(p.summary.runs).toEqual(["Front 12 m", "Back 12 m", "End 8.1 m", "Other end 8.1 m"]);
    expect(p.summary.platform).toBe(4.7);
    expect(p.summary.lifts).toBe(3);
    expect(qty(p, "Base plates")).toBe(p.summary.uprights);
    expect(qty(p, "Scaffold boards")).toBe(5 * (4 * 2 + 3 * 2)); // 5 boards wide, lapped every 3.6 m
    expect(qty(p, "Ladder")).toBe(1);
    expect(p.parts.some((x) => x.group === "Pavement")).toBe(false);
  });

  it("a mid-terrace: front and back only, with stop ends, and its guard rails close the ends", () => {
    const p = scaffoldPlan({ ...defaultScaffold(), ends: 0, gableLifts: false });
    expect(p.summary.runs).toEqual(["Front 9 m", "Back 9 m"]);
    expect(p.parts.find((x) => x.name.startsWith("Scaffold tube 1.8"))!.why).toMatch(/4 guard rails across the stop ends|8 guard rails across the stop ends/);
  });

  it("taller houses need more lifts and ladders; the pavement adds a permit, barriers and lights", () => {
    const p = scaffoldPlan({ ...defaultScaffold(), eaves: 7.9, pavement: true });
    expect(p.summary.lifts).toBe(4);
    expect(qty(p, "Ladder")).toBe(2);
    expect(qty(p, "Scaffold permit")).toBe(1);
    expect(qty(p, "Pedestrian barriers")).toBeGreaterThan(0);
    expect(p.safety.join(" ")).toMatch(/barriers round the base/);
  });

  it("stepped lifts up the pointed ends reach the verges; sloped roofs don't need them", () => {
    const off = scaffoldPlan({ ...defaultScaffold(), gableLifts: false, pitch: 45 });
    const on = scaffoldPlan({ ...defaultScaffold(), gableLifts: true, pitch: 45 });
    expect(on.summary.gableLifts).toBeGreaterThan(0);
    expect(qty(on, "Scaffold boards")).toBeGreaterThan(qty(off, "Scaffold boards"));
    expect(scaffoldPlan({ ...defaultScaffold(), roof: "hip", gableLifts: true }).summary.gableLifts).toBe(0);
  });

  it("the safety rules cover tags, weekly inspections and guard rail heights", () => {
    const s = scaffoldPlan(defaultScaffold()).safety.join(" ");
    expect(s).toMatch(/green "safe to use" tag/);
    expect(s).toMatch(/every 7 days/);
    expect(s).toMatch(/950 mm/);
  });
});
