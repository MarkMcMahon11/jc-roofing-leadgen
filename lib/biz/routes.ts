import "server-only";
// Road routes yard → site for the delivery tracker (OSRM, free, no key). Cached in memory; straight line if unavailable.
export type Route = { coords: [number, number][]; miles: number; minutes: number; road: boolean };
const cache = new Map<string, { at: number; r: Route }>();
const key = (a: [number, number], b: [number, number]) => `${a[0].toFixed(3)},${a[1].toFixed(3)};${b[0].toFixed(3)},${b[1].toFixed(3)}`;

function straight(a: [number, number], b: [number, number]): Route {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad, dLng = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  const miles = 2 * R * Math.asin(Math.sqrt(h)) * 1.3; // roads aren't straight
  return { coords: [a, b], miles: Math.round(miles * 10) / 10, minutes: Math.max(5, Math.round((miles / 32) * 60)), road: false };
}

const pending = new Map<string, Promise<Route>>();

/** a, b are [lng, lat]. Road routes are cached 6 h; a straight-line fallback only 2 minutes, so a blip in OSRM doesn't stick. */
export async function route(a: [number, number], b: [number, number]): Promise<Route> {
  const k = key(a, b);
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < (hit.r.road ? 6 * 3_600_000 : 120_000)) return hit.r;
  const inFlight = pending.get(k);
  if (inFlight) return inFlight;
  const p = (async () => {
    let r = straight(a, b);
    try {
      const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${a[0]},${a[1]};${b[0]},${b[1]}?overview=simplified&geometries=geojson`, { signal: AbortSignal.timeout(3000), next: { revalidate: 21600 } });
      if (res.ok) {
        const j = await res.json();
        const rt = j?.routes?.[0];
        if (rt?.geometry?.coordinates?.length) r = { coords: rt.geometry.coordinates, miles: Math.round((rt.distance / 1609.34) * 10) / 10, minutes: Math.max(3, Math.round(rt.duration / 60 * 1.15)), road: true }; // vans are slower than cars
      }
    } catch { /* straight line */ }
    cache.set(k, { at: Date.now(), r });
    if (cache.size > 2000) cache.delete(cache.keys().next().value!);
    return r;
  })().finally(() => pending.delete(k));
  pending.set(k, p);
  return p;
}
