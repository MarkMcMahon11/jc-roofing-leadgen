import { requireMe } from "@/lib/auth";
import { weatherMapProps } from "@/lib/biz/weathermap-props";
import { WeatherMap } from "@/components/biz/map/WeatherMap";

export default async function WeatherPage() {
  const { db, org } = await requireMe("roofer");
  const p = await weatherMapProps(db, org);
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Weather map</h1>
      <p className="mb-4 text-sm text-mute">Live rain radar and the 48-hour forecast across Dumfries &amp; Galloway, with every booked job site marked go, caution or stop for the hour you pick.</p>
      <WeatherMap {...p} />
    </>
  );
}
