"use client";
// Live weather map for roofing companies: real rain radar (last ~2 h), 48 h forecast across Dumfries & Galloway drawn as a
// smooth rain field and drifting cloud, animated rain / hail / snow, temperatures and wind, NASA's daily satellite photo,
// 2D or 3D terrain, and job sites coloured go / caution / stop.
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MlMap, Marker as MlMarker } from "maplibre-gl";
import type { GridForecast, HourCell, MapWeather } from "@/lib/biz/weathermap";
import { unpackGrid, type PackedGrid } from "@/lib/biz/wxpack";

export type MapJob = { id: string; ref: string; title: string; town: string; lat: number; lng: number; startDate?: string; status: string };
export type MapYard = { name: string; lat: number; lng: number; color: string };
export type MapWeatherProps = Omit<MapWeather, "grid"> & { packed: PackedGrid };

type Frame = { kind: "radar" | "forecast"; t: number; radarIdx?: number };
type Cell = HourCell & { lat: number; lng: number; name: string; town: boolean };

const TERRAIN = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const HAIL = new Set([96, 99]);
const SNOW = new Set([71, 73, 75, 77, 85, 86]);
const FREEZING_RAIN = new Set([56, 57, 66, 67]);

const fmt = (t: number, withDay = true) => new Date(t).toLocaleString("en-GB", { ...(withDay ? { weekday: "short" } : {}), hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const tempColor = (c: number) => (c <= 0 ? "#2563eb" : c <= 5 ? "#0891b2" : c <= 10 ? "#059669" : c <= 15 ? "#ca8a04" : c <= 20 ? "#ea580c" : "#dc2626");

/** Rain intensity (mm/h) → radar-style colour [r, g, b, alpha 0–255]. */
const RAIN_STOPS: [number, [number, number, number, number]][] = [
  [0.1, [147, 197, 253, 70]], [0.5, [59, 130, 246, 100]], [1, [37, 99, 235, 120]], [2, [22, 163, 74, 140]],
  [4, [234, 179, 8, 160]], [8, [249, 115, 22, 175]], [16, [220, 38, 38, 190]],
];
function rainColor(mm: number): [number, number, number, number] | null {
  if (mm < 0.1) return null;
  let c = RAIN_STOPS[0][1];
  for (const [v, col] of RAIN_STOPS) if (mm >= v) c = col;
  return c;
}
const RAIN_LEGEND = RAIN_STOPS.map(([v, c]) => ({ label: String(v), color: `rgba(${c[0]},${c[1]},${c[2]},${(c[3] / 255).toFixed(2)})` }));

/** Work-at-height verdict for one place and hour (same thresholds as the schedule). */
export function verdict(c: Pick<HourCell, "rain" | "gust" | "code" | "temp">): { level: "go" | "caution" | "stop"; why: string } {
  if (c.gust >= 40) return { level: "stop", why: `gusts ${c.gust} mph` };
  if (HAIL.has(c.code)) return { level: "stop", why: "hail / thunder" };
  if (c.code >= 95) return { level: "stop", why: "thunderstorm" };
  if (FREEZING_RAIN.has(c.code)) return { level: "stop", why: "freezing rain — ice" };
  if (SNOW.has(c.code)) return { level: "stop", why: "snow" };
  if (c.rain >= 2) return { level: "stop", why: `heavy rain ${c.rain.toFixed(1)} mm` };
  if (c.gust >= 30) return { level: "caution", why: `gusts ${c.gust} mph` };
  if (c.rain >= 0.3) return { level: "caution", why: `rain ${c.rain.toFixed(1)} mm` };
  if (c.temp <= 1) return { level: "caution", why: `${c.temp}° — frost / ice on the roof` };
  return { level: "go", why: "dry, light wind" };
}
const LEVEL_COLOR = { go: "#16a34a", caution: "#d97706", stop: "#dc2626" } as const;

/** Value of each grid point at time t (nearest forecast hour), optionally with a simulated storm front passing west → east. */
function cellsAt(grid: GridForecast[], t: number, storm: { start: number } | null): Cell[] {
  return grid.map((g) => {
    let h = g.hours[0];
    for (const x of g.hours) if (Math.abs(x.t - t) < Math.abs(h.t - t)) h = x;
    const c: Cell = { ...h, lat: g.point.lat, lng: g.point.lng, name: g.point.name, town: !!g.point.town };
    if (storm) {
      const front = -5.8 + ((t - storm.start) / 3_600_000) * 0.3; // degrees longitude, ~20 km/h
      const d = Math.abs(c.lng - front - (c.lat - 55) * 0.6); // slanted SW → NE like a real Atlantic front
      if (d < 0.45) {
        const core = d < 0.12 && c.lat > 54.75 && c.lat < 55.35;
        c.rain = Math.max(c.rain, core ? 11 : Math.max(0.4, 5 - d * 11));
        c.gust = Math.max(c.gust, core ? 52 : 38);
        c.code = core ? 99 : Math.max(c.code, 63);
        c.prob = 100;
        c.cloud = 100;
        c.low = 95;
        c.temp = Math.round((c.temp - (core ? 5 : 2)) * 10) / 10;
        c.dir = 250;
      } else if (d < 0.9) {
        c.cloud = Math.max(c.cloud, 80);
        c.low = Math.max(c.low, 50);
      }
    }
    return c;
  });
}

function nearest(cells: Cell[], lat: number, lng: number) {
  let best = cells[0], bd = Infinity;
  for (const c of cells) {
    const d = (c.lat - lat) ** 2 + ((c.lng - lng) * 0.57) ** 2;
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

/** Smooth value at a point from the grid (inverse-distance weighting over points within ~30 km). */
function idw(cells: Cell[], lat: number, lng: number, pick: (c: Cell) => number) {
  let num = 0, den = 0;
  for (const c of cells) {
    const d2 = (c.lat - lat) ** 2 + ((c.lng - lng) * 0.57) ** 2;
    if (d2 > 0.09) continue;
    const w = 1 / (d2 + 0.0004);
    num += pick(c) * w;
    den += w;
  }
  return den ? num / den : 0;
}

/** Tileable value noise for cloud texture. */
function makeNoise(size = 64) {
  const base = Array.from({ length: size * size }, () => Math.random());
  const at = (x: number, y: number) => base[(((y % size) + size) % size) * size + (((x % size) + size) % size)];
  const smooth = (x: number, y: number) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return a + (b - a) * sy;
  };
  return (x: number, y: number) => 0.55 * smooth(x, y) + 0.3 * smooth(x * 2.1, y * 2.1) + 0.15 * smooth(x * 4.3, y * 4.3);
}

export function WeatherMap({ weather, jobs, yards, base, compact = false }: { weather: MapWeatherProps; jobs: MapJob[]; yards: MapYard[]; base: { lat: number; lng: number; town: string }; compact?: boolean }) {
  // Towns arrive with the page; the detailed cloud / rain lattice follows a moment later.
  const [lattice, setLattice] = useState<GridForecast[]>([]);
  useEffect(() => {
    let off = false;
    fetch("/api/weather/field").then((r) => (r.ok ? r.json() : null)).then((pk: PackedGrid | null) => { if (!off && pk?.p?.length) setLattice(unpackGrid(pk)); }).catch(() => {});
    return () => { off = true; };
  }, []);
  const townGrid = useMemo(() => unpackGrid(weather.packed), [weather.packed]);
  const grid = useMemo(() => (lattice.length && lattice[0].hours.length === townGrid[0]?.hours.length ? [...townGrid, ...lattice] : townGrid), [townGrid, lattice]);
  const towns = useMemo(() => townGrid.map((g, i) => ({ g, i })), [townGrid]); // towns come first in `grid`
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markers = useRef<{ temps: MlMarker[]; jobs: MlMarker[]; yards: MlMarker[] }>({ temps: [], jobs: [], yards: [] });
  const [ready, setReady] = useState(false);
  const [mode3d, setMode3d] = useState(false);
  const [layers, setLayers] = useState({ clouds: true, rainmap: true, radar: true, sim: true, satellite: false, temps: true, jobs: true, yards: true });
  const [playing, setPlaying] = useState(false);
  const [storm, setStorm] = useState<{ start: number } | null>(null);
  const [now] = useState(() => Date.now());

  const frames: Frame[] = useMemo(() => {
    const radar: Frame[] = weather.radar.map((r, i) => ({ kind: "radar", t: r.time, radarIdx: i }));
    const lastRadar = radar.at(-1)?.t ?? now - 1;
    const hours = grid[0]?.hours.map((h) => h.t).filter((t) => t > lastRadar + 20 * 60_000) ?? [];
    return [...radar, ...hours.map((t): Frame => ({ kind: "forecast", t }))];
  }, [weather.radar, grid, now]);
  const nowIdx = Math.max(0, frames.findIndex((f) => f.kind === "forecast") - 1);
  const [idx, setIdx] = useState(nowIdx);
  const frame = frames[Math.min(idx, frames.length - 1)];
  const cells = useMemo(() => (grid.length && frame ? cellsAt(grid, frame.t, storm) : []), [grid, frame, storm]);
  // Live values the animation loop reads without restarting.
  const live = useRef({ cells: [] as Cell[], layers, radarShowing: false, frameT: 0 });
  useEffect(() => {
    live.current = { cells, layers, radarShowing: layers.radar && frame?.kind === "radar" && !storm, frameT: frame?.t ?? 0 };
  }, [cells, layers, frame, storm]);

  // ---- map setup (once) ----
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      if (cancelled || !box.current) return;
      const map = new ml.Map({
        container: box.current,
        style: {
          version: 8,
          sources: {
            osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap contributors · radar RainViewer · forecast Open-Meteo · satellite NASA GIBS" },
            dem: { type: "raster-dem", tiles: [TERRAIN], encoding: "terrarium", tileSize: 256, maxzoom: 12 },
            sat: { type: "raster", tiles: [`https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_SNPP_CorrectedReflectance_TrueColor/default/${weather.satelliteDate}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`], tileSize: 256, maxzoom: 9 },
          },
          layers: [
            { id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.35 } },
            { id: "hills", type: "hillshade", source: "dem", paint: { "hillshade-exaggeration": 0.35, "hillshade-shadow-color": "#3b3b3b" } },
            { id: "sat", type: "raster", source: "sat", paint: { "raster-opacity": 0, "raster-opacity-transition": { duration: 300 } } },
          ],
        },
        center: [-3.95, 55.05], zoom: 8.1, minZoom: 6, maxZoom: 13, maxPitch: 75,
        attributionControl: { compact: true },
      });
      map.fitBounds([[-5.15, 54.63], [-2.95, 55.42]], { padding: 20, duration: 0 }); // the whole of D&G, whatever the screen size
      map.addControl(new ml.NavigationControl({ visualizePitch: true }), "top-right");
      map.on("load", () => {
        weather.radar.forEach((r, i) => {
          map.addSource(`radar${i}`, { type: "raster", tiles: [r.url], tileSize: 256, maxzoom: 7 });
          map.addLayer({ id: `radar${i}`, type: "raster", source: `radar${i}`, paint: { "raster-opacity": 0, "raster-opacity-transition": { duration: 250 } } });
        });
        markers.current.temps = towns.map(({ g }) => {
          const el = document.createElement("div");
          el.className = "pointer-events-none";
          return new ml.Marker({ element: el }).setLngLat([g.point.lng, g.point.lat]).addTo(map);
        });
        markers.current.yards = yards.map((y) => {
          const el = document.createElement("div");
          el.innerHTML = `<div title="${y.name}" style="background:${y.color}" class="grid size-7 place-items-center rounded-md text-[11px] font-bold text-white shadow ring-2 ring-white">Y</div>`;
          return new ml.Marker({ element: el }).setLngLat([y.lng, y.lat]).setPopup(new ml.Popup({ offset: 14 }).setText(`${y.name} — supplier yard`)).addTo(map);
        });
        markers.current.jobs = jobs.map((j) => {
          const el = document.createElement("a");
          el.href = `/r/jobs/${j.id}`;
          el.setAttribute("aria-label", `${j.ref} ${j.title}`);
          return new ml.Marker({ element: el }).setLngLat([j.lng, j.lat]).addTo(map);
        });
        mapRef.current = map;
        setReady(true);
      });
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [weather.radar, weather.satelliteDate, towns, jobs, yards]);

  // ---- light / dark: dim the base map at night-time theme so cloud and rain still stand out ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const paint = () => {
      const dark = document.documentElement.classList.contains("dark");
      map.setPaintProperty("osm", "raster-brightness-max", dark ? 0.42 : 1);
      map.setPaintProperty("osm", "raster-saturation", dark ? -0.6 : -0.35);
      map.setPaintProperty("osm", "raster-contrast", dark ? 0.15 : 0);
      map.setPaintProperty("hills", "hillshade-highlight-color", dark ? "#3a4656" : "#ffffff");
      if (mode3d) map.setSky(dark
        ? { "sky-color": "#0b1220", "horizon-color": "#1c2738", "fog-color": "#1c2738", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.3 }
        : { "sky-color": "#9ec5e8", "horizon-color": "#dce8f2", "fog-color": "#dce8f2", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.3 });
    };
    paint();
    const mo = new MutationObserver(paint);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, [ready, mode3d]);

  // ---- 2D / 3D ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (mode3d) {
      map.setTerrain({ source: "dem", exaggeration: 1.8 });
      map.setSky({ "sky-color": "#9ec5e8", "horizon-color": "#dce8f2", "fog-color": "#dce8f2", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.3 });
      map.easeTo({ pitch: 62, bearing: -18, duration: 1200 });
    } else {
      map.setTerrain(null);
      map.easeTo({ pitch: 0, bearing: 0, duration: 800 });
    }
  }, [mode3d, ready]);

  // ---- radar / satellite / markers for the selected time ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !frame) return;
    weather.radar.forEach((_, i) => map.setPaintProperty(`radar${i}`, "raster-opacity", layers.radar && !storm && frame.kind === "radar" && frame.radarIdx === i ? 0.75 : 0));
    map.setPaintProperty("sat", "raster-opacity", layers.satellite ? 0.85 : 0);
    markers.current.temps.forEach((m, k) => {
      const c = cells[towns[k]?.i];
      const el = m.getElement();
      el.style.display = layers.temps && c ? "" : "none";
      if (!c) return;
      el.innerHTML = `<div class="flex flex-col items-center leading-none drop-shadow">
        <span style="background:${tempColor(c.temp)}" class="rounded-full px-1.5 py-0.5 text-[11px] font-bold text-white">${Math.round(c.temp)}°</span>
        <span class="mt-0.5 text-[10px] font-semibold text-slate-900" style="text-shadow:0 0 3px #fff"><span style="display:inline-block;transform:rotate(${c.dir + 180}deg)">↑</span>${c.gust}</span></div>`;
    });
    markers.current.yards.forEach((m) => (m.getElement().style.display = layers.yards ? "" : "none"));
    markers.current.jobs.forEach((m, i) => {
      const j = jobs[i];
      const c = cells.length ? nearest(cells, j.lat, j.lng) : null;
      const v = c ? verdict(c) : null;
      const el = m.getElement();
      el.style.display = layers.jobs ? "" : "none";
      el.title = `${j.ref} ${j.title} — ${v ? `${v.level.toUpperCase()}: ${v.why}` : ""}`;
      el.innerHTML = `<div style="background:${v ? LEVEL_COLOR[v.level] : "#475569"}" class="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold text-white shadow-lg ring-2 ring-white">⌂ ${j.ref}</div>`;
    });
  }, [frame, cells, layers, ready, weather.radar, jobs, towns, storm]);

  // ---- play ----
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setIdx((i) => (i + 1 >= frames.length ? nowIdx : i + 1)), 900);
    return () => clearInterval(t);
  }, [playing, frames.length, nowIdx]);

  // ---- clouds, rain field and falling rain / hail / snow, drawn over the map ----
  useEffect(() => {
    const cv = canvas.current, holder = box.current;
    if (!cv || !holder) return;
    const ctx = cv.getContext("2d")!;
    const noise = makeNoise();
    // The fields are worked out on a coarse grid and scaled up smoothly: cheap, and soft like real cloud.
    const STEP = 6;
    const field = document.createElement("canvas");
    const fctx = field.getContext("2d")!;
    type P = { x: number; y: number; vx: number; vy: number; life: number; kind: 0 | 1 | 2 };
    let parts: P[] = [];
    let raf = 0, frameNo = 0;
    const max = window.innerWidth < 640 ? 600 : 1400;
    const resize = () => {
      const r = holder.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = r.width * dpr; cv.height = r.height * dpr; cv.style.width = `${r.width}px`; cv.style.height = `${r.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      field.width = Math.ceil(r.width / STEP); field.height = Math.ceil(r.height / STEP);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(holder);

    const drawField = (map: MlMap) => {
      const { cells, layers: L, radarShowing, frameT } = live.current;
      const w = field.width, h = field.height;
      if (!w || !h) return;
      const img = fctx.createImageData(w, h);
      const drift = performance.now() / 60_000;
      const showRain = L.rainmap && !radarShowing;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const ll = map.unproject([x * STEP + STEP / 2, y * STEP + STEP / 2]);
          if (!Number.isFinite(ll.lat)) continue;
          let r = 0, g = 0, b = 0, a = 0;
          if (L.clouds) {
            const cover = idw(cells, ll.lat, ll.lng, (c) => c.cloud) / 100;
            if (cover > 0.05) {
              const low = idw(cells, ll.lat, ll.lng, (c) => c.low) / 100;
              const n = noise(ll.lng * 9 + drift * 3 + (frameT / 3_600_000) * 0.25, ll.lat * 14 + drift);
              const dens = Math.max(0, Math.min(1, cover * 1.25 - (1 - n) * 0.85));
              const shade = 255 - low * 70; // low, rain-bearing cloud is greyer
              r = shade; g = shade; b = shade + 6; a = dens * 0.55 * 255;
            }
          }
          if (showRain) {
            const mm = idw(cells, ll.lat, ll.lng, (c) => c.rain);
            if (mm >= 0.1) {
              const hail = idw(cells, ll.lat, ll.lng, (c) => (HAIL.has(c.code) ? 1 : 0));
              const col = hail > 0.35 && mm > 1 ? [192, 38, 211, 185] : rainColor(mm)!;
              const ra = col[3] / 255, ca = a / 255, oa = ra + ca * (1 - ra);
              r = (col[0] * ra + r * ca * (1 - ra)) / oa; g = (col[1] * ra + g * ca * (1 - ra)) / oa; b = (col[2] * ra + b * ca * (1 - ra)) / oa; a = oa * 255;
            }
          }
          const k = (y * w + x) * 4;
          img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = a;
        }
      }
      fctx.putImageData(img, 0, 0);
    };

    const tick = () => {
      const map = mapRef.current;
      const w = cv.clientWidth, h = cv.clientHeight;
      ctx.clearRect(0, 0, w, h);
      if (map) {
        const L = live.current.layers;
        if (L.clouds || L.rainmap) {
          if (frameNo % 4 === 0) drawField(map);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(field, 0, 0, field.width * STEP, field.height * STEP);
        }
        if (L.sim) {
          const zoom = map.getZoom();
          for (const c of live.current.cells) {
            const hail = HAIL.has(c.code), snow = SNOW.has(c.code);
            if (c.rain < 0.05 && !hail) continue;
            const p = map.project([c.lng, c.lat]);
            const mpp = (156543.03 * Math.cos((c.lat * Math.PI) / 180)) / 2 ** zoom;
            const rad = 9_000 / mpp;
            if (p.x < -rad || p.y < -rad || p.x > w + rad || p.y > h + rad) continue;
            const rate = Math.min(5, 0.3 + c.rain * 0.8);
            const windX = Math.sin(((c.dir + 180) * Math.PI) / 180) * Math.min(6, c.gust / 9);
            for (let k = 0; k < rate && parts.length < max; k++) {
              const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * rad;
              const kind: 0 | 1 | 2 = hail && Math.random() < 0.5 ? 1 : snow ? 2 : 0;
              parts.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d - 30, vx: windX * (kind === 2 ? 0.6 : 1), vy: kind === 0 ? 9 + Math.random() * 5 : kind === 1 ? 7 + Math.random() * 3 : 1.6 + Math.random(), life: kind === 2 ? 50 : 14 + Math.random() * 10, kind });
            }
          }
          parts = parts.filter((q) => q.life-- > 0);
          ctx.lineCap = "round";
          for (const q of parts) {
            q.x += q.vx; q.y += q.vy;
            if (q.kind === 0) {
              ctx.strokeStyle = "rgba(30,64,175,0.45)"; ctx.lineWidth = 1.1;
              ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * 1.4, q.y - q.vy * 1.4); ctx.stroke();
            } else if (q.kind === 1) {
              ctx.fillStyle = "rgba(255,255,255,0.95)"; ctx.strokeStyle = "rgba(100,116,139,0.9)"; ctx.lineWidth = 1;
              ctx.beginPath(); ctx.arc(q.x, q.y, 2.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            } else {
              ctx.fillStyle = "rgba(255,255,255,0.9)";
              ctx.beginPath(); ctx.arc(q.x + Math.sin(q.life / 3) * 2, q.y, 1.8, 0, Math.PI * 2); ctx.fill();
            }
          }
        } else parts = [];
      }
      frameNo++;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);

  // ---- summary for the side panel ----
  const townCells = cells.filter((c) => c.town);
  const jobVerdicts = jobs.map((j) => ({ j, v: cells.length ? verdict(nearest(cells, j.lat, j.lng)) : null }));
  const stops = jobVerdicts.filter((x) => x.v?.level === "stop").length;
  const cautions = jobVerdicts.filter((x) => x.v?.level === "caution").length;
  const wettest = [...townCells].sort((a, b) => b.rain - a.rain)[0];
  const coldest = [...townCells].sort((a, b) => a.temp - b.temp)[0];
  const gustiest = [...townCells].sort((a, b) => b.gust - a.gust)[0];
  const cloudAvg = townCells.length ? Math.round(townCells.reduce((s, c) => s + c.cloud, 0) / townCells.length) : 0;
  const hailAt = townCells.filter((c) => HAIL.has(c.code)).map((c) => c.name);
  const windows = useMemo(() => {
    if (!grid.length) return [];
    const out: { from: number; to: number }[] = [];
    let open: number | null = null;
    for (let t = Math.ceil(now / 3_600_000) * 3_600_000; t < now + 36 * 3_600_000; t += 3_600_000) {
      const hr = Number(new Date(t).toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: "Europe/London" }));
      const ok = hr >= 7 && hr < 18 && verdict(nearest(cellsAt(grid, t, storm), base.lat, base.lng)).level === "go";
      if (ok && open === null) open = t;
      if (!ok && open !== null) { if (t - open >= 3 * 3_600_000) out.push({ from: open, to: t }); open = null; }
    }
    return out.slice(0, 3);
  }, [grid, storm, base, now]);

  const toggle = (k: keyof typeof layers) => setLayers((l) => ({ ...l, [k]: !l[k] }));
  const chip = (on: boolean) => `inline-flex min-h-10 items-center rounded-full px-3 text-xs font-semibold ring-1 ${on ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-300"}`;

  if (!grid.length) return <p className="rounded-xl bg-warn-tint p-4 text-sm text-warn">Weather service unavailable right now — try again in a few minutes.</p>;

  return (
    <div className={compact ? "" : "grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]"}>
      <div className="min-w-0">
        <div className={`relative overflow-hidden rounded-xl border border-edge bg-slate-200 shadow-sm ${compact ? "h-72" : "h-[62vh] min-h-[380px]"}`}>
          <div className="absolute inset-0"><div ref={box} className="h-full w-full" /></div>
          <canvas ref={canvas} className="pointer-events-none absolute inset-0 z-[1]" aria-hidden />
          <div className="absolute left-2 top-2 z-[3] flex flex-col gap-1.5">
            <div className="rounded-lg bg-white/90 px-2.5 py-1.5 text-xs shadow backdrop-blur">
              <div className="font-bold">{frame?.kind === "radar" && !storm ? "Live radar" : "Forecast"} · {frame ? fmt(frame.t) : ""}</div>
              {storm && <div className="font-semibold text-bad">Simulated storm</div>}
            </div>
            <button onClick={() => setMode3d((m) => !m)} className="min-h-10 rounded-lg bg-white/90 px-3 text-xs font-bold shadow backdrop-blur">{mode3d ? "2D view" : "3D view"}</button>
          </div>
          {layers.rainmap && (
            <div className="absolute bottom-7 left-2 z-[3] rounded-lg bg-white/90 px-2 py-1.5 text-[10px] shadow backdrop-blur">
              <div className="mb-0.5 font-semibold">Rain mm/h</div>
              <div className="flex items-end gap-0.5">
                {RAIN_LEGEND.map((l) => <div key={l.label} className="flex flex-col items-center"><span className="h-2.5 w-5 rounded-sm" style={{ background: l.color }} /><span>{l.label}</span></div>)}
                <div className="flex flex-col items-center"><span className="h-2.5 w-5 rounded-sm" style={{ background: "rgba(192,38,211,0.85)" }} /><span>hail</span></div>
              </div>
            </div>
          )}
        </div>
        <div className="mt-3 rounded-xl border border-edge bg-card p-3 shadow-sm">
          <div className="flex items-center gap-3">
            <button onClick={() => setPlaying((p) => !p)} className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-white" aria-label={playing ? "Pause" : "Play"}>{playing ? "❚❚" : "▶"}</button>
            <input type="range" min={0} max={frames.length - 1} value={idx} onChange={(e) => { setPlaying(false); setIdx(Number(e.target.value)); }} className="h-10 min-w-0 flex-1 accent-[var(--color-brand)]" aria-label="Time" />
            <button onClick={() => { setPlaying(false); setIdx(nowIdx); }} className="min-h-10 shrink-0 rounded-full px-3 text-xs font-semibold ring-1 ring-slate-300">Now</button>
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-mute"><span>{frames[0] ? fmt(frames[0].t) : ""} (radar)</span><span>{frames.at(-1) ? fmt(frames.at(-1)!.t) : ""} (+48 h)</span></div>
          {compact ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-good-tint px-2 py-1 font-semibold text-good">{jobs.length - stops - cautions} go</span>
              <span className="rounded-full bg-warn-tint px-2 py-1 font-semibold text-warn">{cautions} caution</span>
              <span className="rounded-full bg-bad-tint px-2 py-1 font-semibold text-bad">{stops} stop</span>
              <span className="text-mute">at {frame ? fmt(frame.t, false) : ""}</span>
              <a href="/r/weather" className="ml-auto inline-flex min-h-10 items-center font-semibold text-brand">Full weather map →</a>
            </div>
          ) : (
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button className={chip(layers.clouds)} onClick={() => toggle("clouds")}>☁️ Clouds</button>
            <button className={chip(layers.rainmap)} onClick={() => toggle("rainmap")}>🌧 Rain map</button>
            <button className={chip(layers.radar)} onClick={() => toggle("radar")}>📡 Radar</button>
            <button className={chip(layers.sim)} onClick={() => toggle("sim")}>Rain / hail animation</button>
            <button className={chip(layers.satellite)} onClick={() => toggle("satellite")}>🛰 Satellite (daily)</button>
            <button className={chip(layers.temps)} onClick={() => toggle("temps")}>Temp &amp; wind</button>
            <button className={chip(layers.jobs)} onClick={() => toggle("jobs")}>My jobs</button>
            <button className={chip(layers.yards)} onClick={() => toggle("yards")}>Supplier yards</button>
            <button className={`${chip(!!storm)} ${storm ? "!bg-red-700 !ring-red-700" : ""}`} onClick={() => { if (storm) setStorm(null); else { setStorm({ start: now }); setIdx(nowIdx); setPlaying(true); } }}>{storm ? "Stop storm demo" : "⚡ Simulate a storm"}</button>
          </div>
          )}
        </div>
      </div>

      {!compact && <aside className="min-w-0 space-y-3 text-sm">
        <div className="rounded-xl border border-edge bg-card p-3 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-mute">Your job sites at {frame ? fmt(frame.t, false) : ""}</div>
          <div className="mt-1 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-good-tint p-2"><div className="text-xl font-bold text-good">{jobs.length - stops - cautions}</div><div className="text-[11px]">Go</div></div>
            <div className="rounded-lg bg-warn-tint p-2"><div className="text-xl font-bold text-warn">{cautions}</div><div className="text-[11px]">Caution</div></div>
            <div className="rounded-lg bg-bad-tint p-2"><div className="text-xl font-bold text-bad">{stops}</div><div className="text-[11px]">Stop</div></div>
          </div>
          <ul className="mt-2 max-h-48 space-y-1 overflow-auto">
            {jobVerdicts.filter((x) => x.v && x.v.level !== "go").map(({ j, v }) => (
              <li key={j.id}><a href={`/r/jobs/${j.id}`} className="flex min-h-10 items-center gap-2 hover:underline"><span className="size-2.5 shrink-0 rounded-full" style={{ background: LEVEL_COLOR[v!.level] }} /><b>{j.ref}</b><span className="truncate text-mute">{v!.why}</span></a></li>
            ))}
            {jobs.length > 0 && !stops && !cautions && <li className="text-good">All job sites workable at this hour.</li>}
            {!jobs.length && <li className="text-mute">No booked jobs to show.</li>}
          </ul>
        </div>
        <div className="rounded-xl border border-edge bg-card p-3 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-mute">Across Dumfries &amp; Galloway at {frame ? fmt(frame.t, false) : ""}</div>
          <ul className="mt-1 space-y-1">
            <li>☁️ Cloud cover: <b>{cloudAvg}%</b> {cloudAvg >= 85 ? "— overcast" : cloudAvg >= 50 ? "— mostly cloudy" : cloudAvg >= 20 ? "— some sun" : "— mostly clear"}</li>
            {wettest && <li>🌧 Wettest: <b>{wettest.name}</b> {wettest.rain.toFixed(1)} mm/h</li>}
            {gustiest && <li>💨 Strongest gusts: <b>{gustiest.name}</b> {gustiest.gust} mph</li>}
            {coldest && <li>🌡 Coldest: <b>{coldest.name}</b> {coldest.temp}°{coldest.temp <= 1 ? " — frost risk on roofs" : ""}</li>}
            <li>🧊 Hail: {hailAt.length ? <b className="text-bad">{hailAt.slice(0, 3).join(", ")}</b> : "none forecast"}</li>
          </ul>
        </div>
        <div className="rounded-xl border border-edge bg-card p-3 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-mute">Best working windows · {base.town}</div>
          {windows.length ? <ul className="mt-1 space-y-1">{windows.map((w) => <li key={w.from}>✅ {fmt(w.from)} – {fmt(w.to, false)}</li>)}</ul> : <p className="mt-1 text-mute">No 3-hour dry, calm window in daylight in the next 36 hours.</p>}
          {weather.sun && <p className="mt-2 text-xs text-mute">Daylight today: {weather.sun.sunrise.slice(11, 16)} – {weather.sun.sunset.slice(11, 16)}</p>}
        </div>
        <div className="rounded-xl border border-edge bg-card p-3 text-xs text-mute shadow-sm">
          <b className="text-ink">How to read it:</b> press ▶ to watch the last 2 hours of real radar, then the 48-hour forecast. <b>Clouds</b> drift with the wind (greyer = low, rain-bearing cloud). The <b>rain map</b> goes light blue → red as rain gets heavier, purple where hail is likely. <b>Satellite</b> shows NASA&apos;s photo of the real cloud from yesterday&apos;s pass. Job pins turn <span className="font-bold text-good">green</span> / <span className="font-bold text-warn">amber</span> / <span className="font-bold text-bad">red</span> for that hour (stop at gusts ≥ 40 mph, heavy rain, hail, snow or ice). Arrows show which way the wind blows, with gust speed in mph.
        </div>
      </aside>}
    </div>
  );
}
