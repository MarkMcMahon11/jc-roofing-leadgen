import { describe, expect, it } from "vitest";
import { assessDay, weatherWatch, workDays } from "./weatherwatch";
import { seedDb } from "../seed";
import type { GridForecast, HourCell } from "./weathermap";

const day = "2026-10-09";
const hours = (f: (h: number) => Partial<HourCell>): HourCell[] =>
  Array.from({ length: 24 }, (_, h) => ({ t: Date.parse(`${day}T${String(h).padStart(2, "0")}:00:00+01:00`), temp: 9, rain: 0, code: 1, gust: 12, dir: 240, prob: 10, cloud: 0, low: 0, ...f(h) }));

describe("weather watch", () => {
  it("fine day → no warning", () => expect(assessDay(hours(() => ({})), day, "reslate")).toBeNull());
  it("hail → do not proceed", () => {
    const a = assessDay(hours((h) => (h === 14 ? { code: 96, rain: 3 } : {})), day, "reslate")!;
    expect(a.level).toBe("stop");
    expect(a.hazards).toContain("hail");
    expect(a.advice).toMatch(/Do not proceed/);
  });
  it("morning frost only → proceed with caution, start later", () => {
    const a = assessDay(hours((h) => (h < 10 ? { temp: -1 } : {})), day, "retile")!;
    expect(a.level).toBe("caution");
    expect(a.hazards).toEqual(["ice"]);
    expect(a.advice).toMatch(/Start after 10:00/);
  });
  it("gusts 40+ → stop; light rain on a GRP flat roof → stop", () => {
    expect(assessDay(hours((h) => (h === 12 ? { gust: 45 } : {})), day, "repair")!.level).toBe("stop");
    expect(assessDay(hours((h) => (h === 9 ? { rain: 0.5 } : {})), day, "flat")!.level).toBe("stop");
    expect(assessDay(hours((h) => (h === 9 ? { rain: 0.5 } : {})), day, "reslate")).toBeNull();
  });
  it("working days skip Sundays", () => {
    expect(workDays({ startDate: "2026-10-10", days: 2 } as never)).toEqual(["2026-10-10", "2026-10-12"]);
  });
  it("warns owner + crew once per job/day/hazard", () => {
    const now = Date.parse(`${day}T06:00:00+01:00`);
    const db = seedDb(now - 86_400_000);
    db.messages = [];
    const job = db.jobs.find((j) => j.status === "booked" && j.crewIds.length)!;
    job.startDate = day;
    const grid: GridForecast[] = [{ point: { name: "x", lat: 55, lng: -3.6 }, hours: hours((h) => (h === 13 ? { code: 99, rain: 6, gust: 50 } : {})) }];
    const n = weatherWatch(db, now, grid, () => ({ lat: 55, lng: -3.6 }));
    expect(n).toBeGreaterThan(0);
    const mine = db.messages.filter((m) => m.ref === job.id);
    expect(mine.length).toBe(job.crewIds.length + 1);
    expect(mine[0].body).toMatch(/Do not proceed/);
    expect(weatherWatch(db, now, grid, () => ({ lat: 55, lng: -3.6 }))).toBe(0);
  });
});
