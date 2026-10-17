import { describe, expect, it } from "vitest";
import { along, splitAt } from "./liveFx";

describe("live-run route split", () => {
  const route: [number, number][] = [[0, 0], [1, 0], [2, 0]];
  it("cuts the route at the vehicle: driven part ends and the road ahead starts at the same point", () => {
    const s = splitAt(route, 0.25);
    expect(s.pos).toEqual([0.5, 0]);
    expect(s.done).toEqual([[0, 0], [0.5, 0]]);
    expect(s.ahead).toEqual([[0.5, 0], [1, 0], [2, 0]]);
  });
  it("clamps to the start and the end", () => {
    expect(along(route, -1)).toEqual([0, 0]);
    expect(along(route, 2)).toEqual([2, 0]);
    expect(splitAt(route, 1).done.at(-1)).toEqual([2, 0]);
  });
  it("handles a one-point route", () => {
    expect(splitAt([[3, 4]], 0.5).pos).toEqual([3, 4]);
  });
});
