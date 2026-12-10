import "server-only";
// Data for the live weather map: an hourly forecast for a grid of points across Dumfries & Galloway (Open-Meteo, free,
// no key) plus the live rain-radar frames (RainViewer, free, no key). Everything degrades to "unavailable", never throws.

export type GridPoint = { name: string; lat: number; lng: number; town?: boolean };
export type HourCell = { t: number; temp: number; rain: number; code: number; gust: number; dir: number; prob: number; cloud: number; low: number };
export type GridForecast = { point: GridPoint; hours: HourCell[] };
export type RadarFrame = { time: number; url: string };
export type MapWeather = { generatedAt: number; grid: GridForecast[]; radar: RadarFrame[]; sun: { sunrise: string; sunset: string } | null; satelliteDate: string };

// Towns plus hill / coast points so rain fronts show across the whole region, not just where people live.
export const GRID: GridPoint[] = [
  { name: "Dumfries", lat: 55.0709, lng: -3.6051 }, { name: "Annan", lat: 54.9884, lng: -3.2615 }, { name: "Lockerbie", lat: 55.1206, lng: -3.3545 },
  { name: "Moffat", lat: 55.3333, lng: -3.4417 }, { name: "Castle Douglas", lat: 54.9407, lng: -3.9283 }, { name: "Dalbeattie", lat: 54.9312, lng: -3.8205 },
  { name: "Kirkcudbright", lat: 54.8376, lng: -4.0479 }, { name: "Stranraer", lat: 54.9035, lng: -5.0247 }, { name: "Newton Stewart", lat: 54.9575, lng: -4.4831 },
  { name: "Thornhill", lat: 55.2405, lng: -3.7704 }, { name: "Sanquhar", lat: 55.3667, lng: -3.9244 }, { name: "Langholm", lat: 55.1514, lng: -2.9998 },
  { name: "Gretna", lat: 55.0013, lng: -3.0634 }, { name: "Wigtown", lat: 54.8693, lng: -4.4434 }, { name: "New Galloway", lat: 55.0747, lng: -4.1426 },
  { name: "Gatehouse of Fleet", lat: 54.8831, lng: -4.1823 }, { name: "Portpatrick", lat: 54.8424, lng: -5.1175 }, { name: "Drummore", lat: 54.6914, lng: -4.8956 },
  { name: "Glenluce", lat: 54.8786, lng: -4.8169 }, { name: "Carsphairn", lat: 55.2122, lng: -4.2641 }, { name: "Moniaive", lat: 55.1967, lng: -3.9192 },
  { name: "Eskdalemuir", lat: 55.2797, lng: -3.1990 }, { name: "Southerness", lat: 54.8749, lng: -3.5966 }, { name: "Glentrool", lat: 55.0700, lng: -4.4800 },
  { name: "Wanlockhead", lat: 55.3965, lng: -3.7830 }, { name: "Kirkpatrick Fleming", lat: 55.0236, lng: -3.1630 }, { name: "Isle of Whithorn", lat: 54.6990, lng: -4.3650 },
];

for (const p of GRID) p.town = true;
// A regular lattice over the region and the sea around it, so rain bands and cloud show as real weather, not blobs round towns.
const LATTICE: GridPoint[] = [];
for (let la = 54.45; la <= 55.65; la += 0.15) for (let lo = -5.5; lo <= -2.6; lo += 0.32) LATTICE.push({ name: `${la.toFixed(2)},${lo.toFixed(2)}`, lat: Math.round(la * 100) / 100, lng: Math.round(lo * 100) / 100 });

const coords = new Map(GRID.map((p) => [p.name, p]));
/** Where to pin a job / yard: its town's coordinates (Dumfries if unknown) nudged so pins in one town don't overlap. */
export function placeOf(town: string, seed: string): { lat: number; lng: number } {
  const base = coords.get(town) ?? coords.get(town.replace(/,.*$/, "").trim()) ?? coords.get("Dumfries")!;
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { lat: base.lat + (((h % 1000) / 1000) - 0.5) * 0.03, lng: base.lng + ((((h >>> 10) % 1000) / 1000) - 0.5) * 0.05 };
}

// If a weather service is down, don't keep every page waiting on it: remember the failure for 2 minutes.
const failedUntil = new Map<string, number>();
async function getJson(url: string, revalidate: number) {
  const host = new URL(url).host;
  if ((failedUntil.get(host) ?? 0) > Date.now()) return null;
  try {
    const r = await fetch(url, { next: { revalidate }, signal: AbortSignal.timeout(3500) });
    if (r.ok) return await r.json();
  } catch { /* fall through */ }
  failedUntil.set(host, Date.now() + 120_000);
  return null;
}

type Hourly = { time: number[]; temperature_2m: number[]; precipitation: number[]; weather_code: number[]; wind_gusts_10m: number[]; wind_direction_10m: number[]; precipitation_probability: (number | null)[]; cloud_cover: (number | null)[]; cloud_cover_low: (number | null)[] };
const HOURLY = "hourly=temperature_2m,precipitation,weather_code,wind_gusts_10m,wind_direction_10m,precipitation_probability,cloud_cover,cloud_cover_low&wind_speed_unit=mph&timezone=UTC&timeformat=unixtime&past_hours=2&forecast_hours=48";
const forecastUrl = (pts: GridPoint[]) => `https://api.open-meteo.com/v1/forecast?latitude=${pts.map((p) => p.lat).join(",")}&longitude=${pts.map((p) => p.lng).join(",")}&${HOURLY}`;

function toGrid(fc: unknown, pts: GridPoint[]): GridForecast[] {
  const list: { hourly: Hourly }[] = Array.isArray(fc) ? fc : fc ? [fc as { hourly: Hourly }] : [];
  if (list.length !== pts.length) return [];
  return list.map((f, i) => ({
    point: pts[i],
    hours: f.hourly.time.map((t, k) => ({
      t: t * 1000, temp: Math.round(f.hourly.temperature_2m[k] * 10) / 10, rain: f.hourly.precipitation[k] ?? 0, code: f.hourly.weather_code[k] ?? 0,
      gust: Math.round(f.hourly.wind_gusts_10m[k] ?? 0), dir: Math.round(f.hourly.wind_direction_10m[k] ?? 0), prob: f.hourly.precipitation_probability[k] ?? 0,
      cloud: f.hourly.cloud_cover?.[k] ?? 0, low: f.hourly.cloud_cover_low?.[k] ?? 0,
    })),
  }));
}

/** The detailed lattice (cloud / rain field), fetched in parallel pieces with a longer timeout; loaded by the browser after the page. */
export async function loadLattice(): Promise<GridForecast[]> {
  const pieces: GridPoint[][] = [];
  for (let i = 0; i < LATTICE.length; i += 30) pieces.push(LATTICE.slice(i, i + 30));
  const res = await Promise.all(pieces.map(async (pts) => {
    try {
      const r = await fetch(forecastUrl(pts), { next: { revalidate: 1800 }, signal: AbortSignal.timeout(20000) });
      return r.ok ? toGrid(await r.json(), pts) : [];
    } catch { return []; }
  }));
  return res.flat();
}

export async function loadMapWeather(): Promise<MapWeather> {
  const [fc, radar, sun] = await Promise.all([
    getJson(forecastUrl(GRID), 1800),
    getJson("https://api.rainviewer.com/public/weather-maps.json", 300),
    getJson("https://api.open-meteo.com/v1/forecast?latitude=55.07&longitude=-3.6&daily=sunrise,sunset&timezone=Europe%2FLondon&forecast_days=1", 3600),
  ]);
  const grid = toGrid(fc, GRID);
  const host = radar?.host as string | undefined;
  const frames: RadarFrame[] = host && Array.isArray(radar?.radar?.past)
    ? [...radar.radar.past, ...(radar.radar.nowcast ?? [])].map((f: { time: number; path: string }) => ({ time: f.time * 1000, url: `${host}${f.path}/256/{z}/{x}/{y}/2/1_1.png` }))
    : [];
  const s = sun?.daily ? { sunrise: String(sun.daily.sunrise?.[0] ?? ""), sunset: String(sun.daily.sunset?.[0] ?? "") } : null;
  // NASA's daily satellite photo: yesterday's is complete over Scotland (today's fills in during the afternoon).
  const satelliteDate = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  return { generatedAt: Date.now(), grid, radar: frames, sun: s, satelliteDate };
}
