import { requireMe } from "@/lib/auth";
import { loadMapWeather, placeOf } from "@/lib/biz/weathermap";
import { WeatherMap } from "@/components/biz/map/WeatherMap";
import { packGrid } from "@/lib/biz/wxpack";

export default async function WeatherPage() {
  const { db, org } = await requireMe("roofer");
  const weather = await loadMapWeather();
  const jobs = db.jobs
    .filter((j) => j.rooferId === org.id && (j.status === "booked" || j.status === "in_progress"))
    .map((j) => ({ id: j.id, ref: j.ref, title: j.title, town: j.town, status: j.status, startDate: j.startDate, ...placeOf(j.town, j.id) }));
  const yards = db.orgs.filter((o) => o.kind === "supplier").map((s) => ({ name: s.name, color: s.color, ...placeOf(s.town, s.id) }));
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Weather map</h1>
      <p className="mb-4 text-sm text-mute">Live rain radar and the 48-hour forecast across Dumfries &amp; Galloway, with every booked job site marked go, caution or stop for the hour you pick.</p>
      <WeatherMap weather={{ generatedAt: weather.generatedAt, radar: weather.radar, sun: weather.sun, satelliteDate: weather.satelliteDate, packed: packGrid(weather.grid) }} jobs={jobs} yards={yards} base={{ ...placeOf(org.town, "base"), town: org.town }} />
    </>
  );
}
