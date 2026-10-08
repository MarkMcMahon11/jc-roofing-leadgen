import { expect, it } from "vitest";
import { packGrid, unpackGrid } from "./wxpack";

it("pack / unpack round-trips the forecast", () => {
  const grid = [{ point: { name: "Dumfries", lat: 55.07, lng: -3.6, town: true }, hours: [{ t: 1, temp: 9.24, rain: 1.26, code: 61, gust: 31, dir: 245, prob: 80, cloud: 95, low: 70 }] }];
  const back = unpackGrid(JSON.parse(JSON.stringify(packGrid(grid))));
  expect(back[0].point).toEqual(grid[0].point);
  expect(back[0].hours[0]).toEqual({ ...grid[0].hours[0], temp: 9.2, rain: 1.3 });
});
