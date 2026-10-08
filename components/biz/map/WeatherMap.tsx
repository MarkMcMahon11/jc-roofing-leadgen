"use client";
// Live weather map for roofing companies: real rain radar (last ~2 h) + 48 h forecast across Dumfries & Galloway,
// animated rain / hail / snow, temperatures and wind, 2D or 3D terrain, job sites coloured go / caution / stop.
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MlMap, Marker as MlMarker } from "maplibre-gl";
import type { GridForecast, HourCell, MapWeather } from "@/lib/biz/weathermap";

export type MapJob = { id: string; ref: string; title: string; town: string; lat: number; lng: number; startDate?: string; status: string };
export type MapYard = { name: string; lat: number; lng: number; color: string };

type Frame = { kind: "radar" | "forecast"; t: number; radarIdx?: number };
type Cell = HourCell & { lat: number; lng: number; name: string };

const TERRAIN = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const HAIL = new Set([96, 99]);
const SNOW = new Set([71, 73, 75, 77, 85, 86]);
const FREEZING_RAIN = new Set([56, 57, 66, 67]);

const fmt = (t: number, withDay = true) => new Date(t).toLocaleString("en-GB", { ...(withDay ? { weekday: "short" } : {}), hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const tempColor = (c: number) => (c <= 0 ? "#2563eb" : c <= 5 ? "#0891b2" : c <= 10 ? "#059669" : c <= 15 ? "#ca8a04" : c <= 20 ? "#ea580c" : "#dc2626");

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
    const c: Cell = { ...h, lat: g.point.lat, lng: g.point.lng, name: g.point.name };
    if (storm) {
      const front = -5.6 + ((t - storm.start) / 3_600_000) * 0.3; // degrees longitude, ~20 km/h
      const d = Math.abs(c.lng - front);
      if (d < 0.35) {
        const core = d < 0.12 && c.lat > 54.8 && c.lat < 55.3;
        c.rain = Math.max(c.rain, core ? 9 : 4 - d * 8);
        c.gust = Math.max(c.gust, core ? 52 : 38);
        c.code = core ? 99 : Math.max(c.code, 63);
        c.prob = 100;
        c.temp = Math.round((c.temp - (core ? 5 : 2)) * 10) / 10;
        c.dir = 250;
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

export function WeatherMap({ weather, jobs, yards, base }: { weather: MapWeather; jobs: MapJob[]; yards: MapYard[]; base: { lat: number; lng: number; town: string } }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markers = useRef<{ temps: MlMarker[]; jobs: MlMarker[]; yards: MlMarker[] }>({ temps: [], jobs: [], yards: [] });
  const [ready, setReady] = useState(false);
  const [mode3d, setMode3d] = useState(false);
  const [layers, setLayers] = useState({ radar: true, sim: true, temps: true, jobs: true, yards: true });
  const [playing, setPlaying] = useState(false);
  const [storm, setStorm] = useState<{ start: number } | null>(null);
  const [now] = useState(() => Date.now());

  const frames: Frame[] = useMemo(() => {
    const radar: Frame[] = weather.radar.map((r, i) => ({ kind: "radar", t: r.time, radarIdx: i }));
    const lastRadar = radar.at(-1)?.t ?? now - 1;
    const hours = weather.grid[0]?.hours.map((h) => h.t).filter((t) => t > lastRadar + 20 * 60_000) ?? [];
    return [...radar, ...hours.map((t): Frame => ({ kind: "forecast", t }))];
  }, [weather, now]);
  const nowIdx = Math.max(0, frames.findIndex((f) => f.kind === "forecast") - 1);
  const [idx, setIdx] = useState(nowIdx);
  const frame = frames[Math.min(idx, frames.length - 1)];
  const cells = useMemo(() => (weather.grid.length && frame ? cellsAt(weather.grid, frame.t, storm) : []), [weather.grid, frame, storm]);
  const cellsRef = useRef<Cell[]>([]);
  useEffect(() => { cellsRef.current = cells; }, [cells]);
  const simOn = useRef(layers.sim);
  useEffect(() => { simOn.current = layers.sim; }, [layers.sim]);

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
            osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap contributors · radar RainViewer · forecast Open-Meteo" },
            dem: { type: "raster-dem", tiles: [TERRAIN], encoding: "terrarium", tileSize: 256, maxzoom: 12 },
          },
          layers: [
            { id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.35 } },
            { id: "hills", type: "hillshade", source: "dem", paint: { "hillshade-exaggeration": 0.35, "hillshade-shadow-color": "#3b3b3b" } },
          ],
        },
        center: [-3.95, 55.05], zoom: 8.1, minZoom: 6, maxZoom: 13, maxPitch: 75,
        attributionControl: { compact: true },
      });
      map.addControl(new ml.NavigationControl({ visualizePitch: true }), "top-right");
      map.fitBounds([[-5.15, 54.63], [-2.95, 55.42]], { padding: 20, duration: 0 }); // the whole of D&G, whatever the screen size
      map.on("load", () => {
        weather.radar.forEach((r, i) => {
          map.addSource(`radar${i}`, { type: "raster", tiles: [r.url], tileSize: 256, maxzoom: 7 });
          map.addLayer({ id: `radar${i}`, type: "raster", source: `radar${i}`, paint: { "raster-opacity": 0, "raster-opacity-transition": { duration: 250 } } });
        });
        // temperature + wind readings
        markers.current.temps = weather.grid.map((g) => {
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
  }, [weather, jobs, yards]);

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

  // ---- radar frame / markers for the selected time ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !frame) return;
    weather.radar.forEach((_, i) => map.setPaintProperty(`radar${i}`, "raster-opacity", layers.radar && frame.kind === "radar" && frame.radarIdx === i ? 0.75 : 0));
    markers.current.temps.forEach((m, i) => {
      const c = cells[i];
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
  }, [frame, cells, layers, ready, weather.radar, jobs]);

  // ---- play ----
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setIdx((i) => (i + 1 >= frames.length ? nowIdx : i + 1)), 900);
    return () => clearInterval(t);
  }, [playing, frames.length, nowIdx]);

  // ---- rain / hail / snow particles drawn over the map ----
  useEffect(() => {
    const cv = canvas.current, holder = box.current;
    if (!cv || !holder) return;
    const ctx = cv.getContext("2d")!;
    type P = { x: number; y: number; vx: number; vy: number; life: number; kind: 0 | 1 | 2 };
    let parts: P[] = [];
    let raf = 0;
    const max = window.innerWidth < 640 ? 700 : 1600;
    const resize = () => {
      const r = holder.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = r.width * dpr; cv.height = r.height * dpr; cv.style.width = `${r.width}px`; cv.style.height = `${r.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(holder);
    const tick = () => {
      const map = mapRef.current;
      const w = cv.clientWidth, h = cv.clientHeight;
      ctx.clearRect(0, 0, w, h);
      if (map && simOn.current) {
        const zoom = map.getZoom();
        for (const c of cellsRef.current) {
          const hail = HAIL.has(c.code), snow = SNOW.has(c.code);
          if (c.rain < 0.05 && !hail) continue;
          const p = map.project([c.lng, c.lat]);
          const mpp = (156543.03 * Math.cos((c.lat * Math.PI) / 180)) / 2 ** zoom;
          const r = 13_000 / mpp; // ~13 km around each point
          if (p.x < -r || p.y < -r || p.x > w + r || p.y > h + r) continue;
          const rate = Math.min(9, 0.6 + c.rain * 1.4) * (hail ? 0.8 : 1);
          const windX = Math.sin(((c.dir + 180) * Math.PI) / 180) * Math.min(6, c.gust / 9);
          for (let k = 0; k < rate && parts.length < max; k++) {
            const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r;
            const kind: 0 | 1 | 2 = hail && Math.random() < 0.5 ? 1 : snow ? 2 : 0;
            parts.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d - 30, vx: windX * (kind === 2 ? 0.6 : 1), vy: kind === 0 ? 9 + Math.random() * 5 : kind === 1 ? 7 + Math.random() * 3 : 1.6 + Math.random(), life: kind === 2 ? 50 : 14 + Math.random() * 10, kind });
          }
        }
        parts = parts.filter((q) => q.life-- > 0);
        ctx.lineCap = "round";
        for (const q of parts) {
          q.x += q.vx; q.y += q.vy;
          if (q.kind === 0) {
            ctx.strokeStyle = "rgba(37,99,235,0.55)"; ctx.lineWidth = 1.3;
            ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * 1.6, q.y - q.vy * 1.6); ctx.stroke();
          } else if (q.kind === 1) {
            ctx.fillStyle = "rgba(255,255,255,0.95)"; ctx.strokeStyle = "rgba(100,116,139,0.9)"; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(q.x, q.y, 2.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          } else {
            ctx.fillStyle = "rgba(255,255,255,0.9)";
            ctx.beginPath(); ctx.arc(q.x + Math.sin(q.life / 3) * 2, q.y, 1.8, 0, Math.PI * 2); ctx.fill();
          }
        }
      } else parts = [];
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);

  // ---- summary for the side panel ----
  const jobVerdicts = jobs.map((j) => ({ j, v: cells.length ? verdict(nearest(cells, j.lat, j.lng)) : null }));
  const stops = jobVerdicts.filter((x) => x.v?.level === "stop").length;
  const cautions = jobVerdicts.filter((x) => x.v?.level === "caution").length;
  const wettest = [...cells].sort((a, b) => b.rain - a.rain)[0];
  const coldest = [...cells].sort((a, b) => a.temp - b.temp)[0];
  const gustiest = [...cells].sort((a, b) => b.gust - a.gust)[0];
  const hailAt = cells.filter((c) => HAIL.has(c.code)).map((c) => c.name);
  // Best dry window over the next 12 daylight hours at the company's base.
  const windows = useMemo(() => {
    if (!weather.grid.length) return [];
    const out: { from: number; to: number }[] = [];
    let open: number | null = null;
    for (let t = Math.ceil(now / 3_600_000) * 3_600_000; t < now + 36 * 3_600_000; t += 3_600_000) {
      const hr = Number(new Date(t).toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: "Europe/London" }));
      const ok = hr >= 7 && hr < 18 && verdict(nearest(cellsAt(weather.grid, t, storm), base.lat, base.lng)).level === "go";
      if (ok && open === null) open = t;
      if (!ok && open !== null) { if (t - open >= 3 * 3_600_000) out.push({ from: open, to: t }); open = null; }
    }
    return out.slice(0, 3);
  }, [weather.grid, storm, base, now]);

  const toggle = (k: keyof typeof layers) => setLayers((l) => ({ ...l, [k]: !l[k] }));
  const chip = (on: boolean) => `inline-flex min-h-9 items-center rounded-full px-3 text-xs font-semibold ring-1 ${on ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-300"}`;

  if (!weather.grid.length) return <p className="rounded-xl bg-warn-tint p-4 text-sm text-warn">Weather service unavailable right now — try again in a few minutes.</p>;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        <div className="relative h-[62vh] min-h-[380px] overflow-hidden rounded-xl border border-edge bg-slate-200 shadow-sm">
          <div className="absolute inset-0"><div ref={box} className="h-full w-full" /></div>
          <canvas ref={canvas} className="pointer-events-none absolute inset-0" aria-hidden />
          <div className="absolute left-2 top-2 flex flex-col gap-1.5">
            <div className="rounded-lg bg-white/90 px-2.5 py-1.5 text-xs shadow backdrop-blur">
              <div className="font-bold">{frame?.kind === "radar" ? "Live radar" : "Forecast"} · {frame ? fmt(frame.t) : ""}</div>
              {storm && <div className="font-semibold text-bad">Simulated storm</div>}
            </div>
            <button onClick={() => setMode3d((m) => !m)} className="min-h-9 rounded-lg bg-white/90 px-3 text-xs font-bold shadow backdrop-blur">{mode3d ? "2D view" : "3D view"}</button>
          </div>
        </div>
        <div className="mt-3 rounded-xl border border-edge bg-card p-3 shadow-sm">
          <div className="flex items-center gap-3">
            <button onClick={() => setPlaying((p) => !p)} className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-white" aria-label={playing ? "Pause" : "Play"}>{playing ? "❚❚" : "▶"}</button>
            <input type="range" min={0} max={frames.length - 1} value={idx} onChange={(e) => { setPlaying(false); setIdx(Number(e.target.value)); }} className="min-w-0 flex-1 accent-[var(--color-brand)]" aria-label="Time" />
            <button onClick={() => { setPlaying(false); setIdx(nowIdx); }} className="min-h-9 shrink-0 rounded-full px-3 text-xs font-semibold ring-1 ring-slate-300">Now</button>
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-mute"><span>{frames[0] ? fmt(frames[0].t) : ""} (radar)</span><span>{frames.at(-1) ? fmt(frames.at(-1)!.t) : ""} (+48 h)</span></div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button className={chip(layers.radar)} onClick={() => toggle("radar")}>Radar</button>
            <button className={chip(layers.sim)} onClick={() => toggle("sim")}>Rain / hail animation</button>
            <button className={chip(layers.temps)} onClick={() => toggle("temps")}>Temp &amp; wind</button>
            <button className={chip(layers.jobs)} onClick={() => toggle("jobs")}>My jobs</button>
            <button className={chip(layers.yards)} onClick={() => toggle("yards")}>Supplier yards</button>
            <button className={`${chip(!!storm)} ${storm ? "!bg-red-700 !ring-red-700" : ""}`} onClick={() => { if (storm) setStorm(null); else { setStorm({ start: now }); setIdx(nowIdx); setPlaying(true); } }}>{storm ? "Stop storm demo" : "⚡ Simulate a storm"}</button>
          </div>
        </div>
      </div>

      <aside className="min-w-0 space-y-3 text-sm">
        <div className="rounded-xl border border-edge bg-card p-3 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-mute">Your job sites at {frame ? fmt(frame.t, false) : ""}</div>
          <div className="mt-1 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-good-tint p-2"><div className="text-xl font-bold text-good">{jobs.length - stops - cautions}</div><div className="text-[11px]">Go</div></div>
            <div className="rounded-lg bg-warn-tint p-2"><div className="text-xl font-bold text-warn">{cautions}</div><div className="text-[11px]">Caution</div></div>
            <div className="rounded-lg bg-bad-tint p-2"><div className="text-xl font-bold text-bad">{stops}</div><div className="text-[11px]">Stop</div></div>
          </div>
          <ul className="mt-2 max-h-48 space-y-1 overflow-auto">
            {jobVerdicts.filter((x) => x.v && x.v.level !== "go").map(({ j, v }) => (
              <li key={j.id}><a href={`/r/jobs/${j.id}`} className="flex min-h-9 items-center gap-2 hover:underline"><span className="size-2.5 shrink-0 rounded-full" style={{ background: LEVEL_COLOR[v!.level] }} /><b>{j.ref}</b><span className="truncate text-mute">{v!.why}</span></a></li>
            ))}
            {jobs.length > 0 && !stops && !cautions && <li className="text-good">All job sites workable at this hour.</li>}
            {!jobs.length && <li className="text-mute">No booked jobs to show.</li>}
          </ul>
        </div>
        <div className="rounded-xl border border-edge bg-card p-3 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-mute">Across D&amp;G now</div>
          <ul className="mt-1 space-y-1">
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
          <b className="text-ink">How to read it:</b> slide the timeline or press ▶ to watch the last 2 hours of real radar, then the forecast for the next 48 hours. Blue streaks are rain, white balls hail, dots snow, slanted by the wind. Job pins turn <span className="font-bold text-good">green</span> / <span className="font-bold text-warn">amber</span> / <span className="font-bold text-bad">red</span> for that hour (stop at gusts ≥ 40 mph, heavy rain or hail). Arrows show which way the wind blows, with gust speed in mph.
        </div>
      </aside>
    </div>
  );
}
