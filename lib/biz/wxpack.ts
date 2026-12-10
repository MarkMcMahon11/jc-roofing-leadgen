// Compact form of the map forecast for sending to the browser (~5x smaller than the object form).
import type { GridForecast, GridPoint } from "./weathermap";

export type PackedGrid = { p: [string, number, number, 0 | 1][]; t: number[]; v: Record<"temp" | "rain" | "code" | "gust" | "dir" | "prob" | "cloud" | "low", number[][]> };
const KEYS = ["temp", "rain", "code", "gust", "dir", "prob", "cloud", "low"] as const;

export function packGrid(grid: GridForecast[]): PackedGrid {
  const t = grid[0]?.hours.map((h) => h.t) ?? [];
  const v = Object.fromEntries(KEYS.map((k) => [k, grid.map((g) => g.hours.map((h) => (k === "temp" || k === "rain" ? Math.round(h[k] * 10) / 10 : Math.round(h[k]))))])) as PackedGrid["v"];
  return { p: grid.map((g) => [g.point.name, g.point.lat, g.point.lng, g.point.town ? 1 : 0]), t, v };
}

export function unpackGrid(pk: PackedGrid): GridForecast[] {
  return pk.p.map(([name, lat, lng, town], i) => ({
    point: { name, lat, lng, town: !!town } as GridPoint,
    hours: pk.t.map((t, k) => ({ t, temp: pk.v.temp[i][k], rain: pk.v.rain[i][k], code: pk.v.code[i][k], gust: pk.v.gust[i][k], dir: pk.v.dir[i][k], prob: pk.v.prob[i][k], cloud: pk.v.cloud[i][k], low: pk.v.low[i][k] })),
  }));
}
