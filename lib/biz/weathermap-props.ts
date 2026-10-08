import "server-only";
// Everything the weather map component needs for one roofing company (used by the Weather map page and the dashboard).
import type { Db, Org } from "../types";
import { loadMapWeather, placeOf } from "./weathermap";
import { packGrid } from "./wxpack";

export async function weatherMapProps(db: Db, org: Org) {
  const weather = await loadMapWeather();
  const jobs = db.jobs
    .filter((j) => j.rooferId === org.id && (j.status === "booked" || j.status === "in_progress"))
    .map((j) => ({ id: j.id, ref: j.ref, title: j.title, town: j.town, status: j.status, startDate: j.startDate, ...placeOf(j.town, j.id) }));
  const yards = db.orgs.filter((o) => o.kind === "supplier").map((s) => ({ name: s.name, color: s.color, ...placeOf(s.town, s.id) }));
  return {
    weather: { generatedAt: weather.generatedAt, radar: weather.radar, sun: weather.sun, satelliteDate: weather.satelliteDate, packed: packGrid(weather.grid) },
    jobs, yards, base: { ...placeOf(org.town, "base"), town: org.town },
  };
}
