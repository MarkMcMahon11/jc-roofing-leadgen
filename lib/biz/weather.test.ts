import { describe, expect, it } from "vitest";
import { addDays, isSunday, jobRisk, nextDryStart, parseOpenMeteo, riskFor, suggestMove, workDays, type DayForecast, type Forecast } from "./weather";
import { townCoords } from "../geo";
import type { Job } from "../types";

const dry = (date: string, o: Partial<DayForecast> = {}): DayForecast => ({ date, rainMm: 0, rainProb: 5, gustMph: 12, windMph: 8, code: 1, ...o });
const fc = (start: string, n: number, wet: Record<string, Partial<DayForecast>> = {}): Forecast => ({
  town: "Dumfries", fetchedAt: "2026-10-08T00:00:00Z",
  days: Array.from({ length: n }, (_, i) => { const d = addDays(start, i); return dry(d, wet[d]); }),
});

describe("riskFor", () => {
  it("wind thresholds for working at height", () => {
    expect(riskFor(dry("2026-10-08", { gustMph: 29 })).level).toBe("ok");
    expect(riskFor(dry("2026-10-08", { gustMph: 30 })).level).toBe("caution");
    expect(riskFor(dry("2026-10-08", { gustMph: 39.9 })).level).toBe("caution");
    const s = riskFor(dry("2026-10-08", { gustMph: 40 }));
    expect(s.level).toBe("stop");
    expect(s.reason).toMatch(/40 mph/);
  });
  it("rain stops slating at 5 mm or 70%", () => {
    expect(riskFor(dry("d", { rainMm: 5 }), "reslate").level).toBe("stop");
    expect(riskFor(dry("d", { rainProb: 70, rainMm: 1 }), "retile").level).toBe("stop");
    expect(riskFor(dry("d", { rainProb: 90, rainMm: 0.4 }), "retile").level).toBe("caution");
    expect(riskFor(dry("d", { rainMm: 3, rainProb: 55 }), "reslate").level).toBe("caution");
    expect(riskFor(dry("d", { rainMm: 1, rainProb: 30 }), "reslate").level).toBe("ok");
  });
  it("GRP flat roofs need a dry day", () => {
    expect(riskFor(dry("d", { rainMm: 1 }), "flat").level).toBe("stop");
    expect(riskFor(dry("d", { rainProb: 40 }), "flat").level).toBe("stop");
    expect(riskFor(dry("d", { rainMm: 1 }), "reslate").level).toBe("ok");
    expect(riskFor(dry("d", { rainMm: 1 }), "flat").reason).toMatch(/GRP/);
  });
  it("gutter work copes with showers but not a washout", () => {
    expect(riskFor(dry("d", { rainMm: 6, rainProb: 75 }), "gutters").level).toBe("caution");
    expect(riskFor(dry("d", { rainMm: 12 }), "gutters").level).toBe("stop");
  });
  it("thunder, snow and freezing rain stop work", () => {
    for (const code of [95, 99, 71, 75, 86, 66, 57]) expect(riskFor(dry("d", { code }), "repair").level).toBe("stop");
  });
});

describe("dates", () => {
  it("knows Sundays and skips them in a job's working days", () => {
    expect(isSunday("2026-10-11")).toBe(true);
    expect(workDays("2026-10-09", 3)).toEqual(["2026-10-09", "2026-10-10", "2026-10-12"]);
    expect(workDays("2026-10-11", 1)).toEqual(["2026-10-12"]);
  });
});

describe("nextDryStart", () => {
  it("returns the start itself when it's dry", () => {
    expect(nextDryStart(fc("2026-10-08", 16), "2026-10-08", 2, "reslate")).toBe("2026-10-08");
  });
  it("skips wet days and never starts on a Sunday", () => {
    // Thu 8 and Fri 9 wet, Sat 10 dry, Sun 11, Mon 12 wet → a 2-day job can't start Sat (Sat + Mon); Tue 13 + Wed 14 is fine.
    const f = fc("2026-10-08", 16, { "2026-10-08": { rainMm: 9 }, "2026-10-09": { gustMph: 45 }, "2026-10-12": { rainProb: 90, rainMm: 2 } });
    expect(nextDryStart(f, "2026-10-08", 2, "reslate")).toBe("2026-10-13");
    // A 1-day job fits on Saturday.
    expect(nextDryStart(f, "2026-10-08", 1, "reslate")).toBe("2026-10-10");
    // Starting the search on a Sunday rolls to Monday (wet) then Tuesday.
    expect(nextDryStart(f, "2026-10-11", 1, "reslate")).toBe("2026-10-13");
  });
  it("a job spanning a Sunday doesn't need Sunday dry", () => {
    const f = fc("2026-10-08", 16, { "2026-10-11": { rainMm: 30, gustMph: 60 } });
    expect(nextDryStart(f, "2026-10-10", 2, "reslate")).toBe("2026-10-10");
  });
  it("null when no dry spell fits, or no forecast", () => {
    const wet = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [addDays("2026-10-08", i), { rainMm: 8 }]));
    expect(nextDryStart(fc("2026-10-08", 16, wet), "2026-10-08", 1, "reslate")).toBeNull();
    expect(nextDryStart(null, "2026-10-08", 1)).toBeNull();
    expect(nextDryStart(fc("2026-10-08", 5), "2026-10-08", 6)).toBeNull();
  });
});

describe("job helpers", () => {
  const job = { id: "j1", type: "reslate", status: "booked", startDate: "2026-10-09", days: 2 } as Job;
  it("jobRisk lines up the job's days with the forecast", () => {
    const r = jobRisk(job, fc("2026-10-08", 16, { "2026-10-10": { gustMph: 50 } }));
    expect(r.map((x) => x.date)).toEqual(["2026-10-09", "2026-10-10"]);
    expect(r[1].risk?.level).toBe("stop");
  });
  it("suggestMove looks after the current start and after today", () => {
    const f = fc("2026-10-08", 16, { "2026-10-10": { gustMph: 50 } });
    expect(suggestMove(job, f, "2026-10-08")).toBe("2026-10-12");
    expect(suggestMove({ ...job, status: "in_progress" } as Job, f, "2026-10-08")).toBeNull();
  });
});

describe("Open-Meteo parsing and towns", () => {
  it("parses the daily block and tolerates nulls", () => {
    const f = parseOpenMeteo("Annan", { daily: { time: ["2026-10-08"], precipitation_sum: [7.1], precipitation_probability_max: [null], wind_gusts_10m_max: [34.9], wind_speed_10m_max: [18], weather_code: [61] } }, "x");
    expect(f?.days[0]).toEqual({ date: "2026-10-08", rainMm: 7.1, rainProb: 0, gustMph: 34.9, windMph: 18, code: 61 });
    expect(parseOpenMeteo("Annan", {}, "x")).toBeNull();
  });
  it("finds town coordinates forgivingly", () => {
    expect(townCoords("castle douglas")).not.toBeNull();
    expect(townCoords("Nowhere")).toBeNull();
  });
});
