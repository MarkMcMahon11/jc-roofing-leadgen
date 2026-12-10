"use client";
// Homeowner's live map: their home, the roofing crew driving over (emergency call-outs, surveys, start days) and the
// materials vans heading to the house, each with a status bar. Crew position is estimated from the time the roofer
// gave until a crew member clocks in on site; vans use the driver's GPS when shared.
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Map as MlMap, Marker as MlMarker, GeoJSONSource } from "maplibre-gl";
import type { CrewTrip, HomeLive } from "@/lib/biz/hometrack";
import type { TrackedDelivery } from "@/lib/biz/tracking";
import { DeliveryStatusBar, whereIs } from "@/components/biz/track/Tracker";
import { addFxLayers, along, runFx, type FxTrip } from "@/components/biz/track/liveFx";
import { useRefreshOnChange } from "@/components/useRefreshOnChange";

const hhmm = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

export function crewWhere(c: CrewTrip, now: number): { pos: [number, number]; progress: number; label: string; stage: 0 | 1 | 2 } {
  const dur = Math.max(5, c.minutes) * 60_000;
  const dep = c.arriveAt - dur;
  if (c.arrivedAt && c.arrivedAt <= now) return { pos: c.home, progress: 1, label: `Crew on site since ${hhmm(c.arrivedAt)}`, stage: 2 };
  if (now < dep) return { pos: c.from, progress: 0, label: `Leaving ${c.fromTown} about ${hhmm(dep)} — arriving about ${hhmm(c.arriveAt)}`, stage: 0 };
  if (now < c.arriveAt) {
    const f = (now - dep) / dur;
    return { pos: along(c.route, f), progress: f, label: `On the way · arriving about ${hhmm(c.arriveAt)} · ${Math.max(0.1, Math.round(c.miles * (1 - f) * 10) / 10)} mi to go (estimated)`, stage: 1 };
  }
  return { pos: along(c.route, 0.97), progress: 0.97, label: `Due now — arriving any minute (expected ${hhmm(c.arriveAt)})`, stage: 1 };
}

/**
 * Homeowner view only: a trip "ends" once it reaches the house — the materials are delivered (or the van's drive time /
 * GPS says it's there), or the crew has clocked in on site (or is 30 min past the arrival time). It then drops off their
 * map and list. Roofers and suppliers keep the full live tracking on their own screens.
 */
export function vanArrived(d: TrackedDelivery, now: number) {
  if (d.status === "delivered" || d.status === "collected" || d.receivedAt) return true; // the roofer's crew already took it
  if (d.status !== "dispatched" || !d.departedAt) return false;
  if (d.gps) return whereIs(d, now).progress >= 0.98;
  return now - d.departedAt >= d.minutes * 60_000; // demo and estimated vans stop at the door instead of looping
}
export const crewArrived = (c: CrewTrip, now: number) => (!!c.arrivedAt && c.arrivedAt <= now) || now >= c.arriveAt + 30 * 60_000;

function CrewBar({ c, now }: { c: CrewTrip; now: number }) {
  const w = crewWhere(c, now);
  const steps = ["Booked", "On the way", "On site"];
  return (
    <div>
      <ol className="grid grid-cols-3 gap-1 text-[10px] font-semibold sm:text-xs">
        {steps.map((s, i) => {
          const done = i <= w.stage;
          const active = i === w.stage + 1;
          return (
            <li key={s} className="min-w-0">
              <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-2 rounded-full" style={{ width: done ? "100%" : active && i === 2 ? `${Math.round(w.progress * 100)}%` : active ? "15%" : "0%", background: done ? "var(--color-brand, #0f766e)" : "#f59e0b" }} /></div>
              <div className={`mt-1 truncate ${done ? "text-ink" : "text-mute"}`}>{s}</div>
            </li>
          );
        })}
      </ol>
      <p className={`mt-1 text-xs ${w.stage === 2 ? "text-good" : "text-mute"}`}>{w.label}</p>
    </div>
  );
}

export function HomeTracker({ live, serverNow }: { live: HomeLive; serverNow: number }) {
  const [now, setNow] = useState(serverNow); // same first render on server and browser, then ticks
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const marks = useRef(new Map<string, MlMarker>());
  const lib = useRef<typeof import("maplibre-gl") | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => { const t = setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 1000); return () => clearInterval(t); }, []);
  const crews = live.crews.filter((c) => !crewArrived(c, now));
  const vans = live.deliveries.filter((d) => !vanArrived(d, now));
  // One card and one pin per roofer at base (a roofer can have accepted two of the homeowner's requests)
  const atBase = Object.values(live.booked.filter((b) => !crews.some((c) => c.id === b.id)).reduce<Record<string, typeof live.booked[number] & { reasons: string[] }>>((m, b) => {
    const g = m[b.roofer] ?? { ...b, reasons: [] };
    g.reasons.push(b.reason + (b.when ? ` · ${new Date(b.when).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}` : ""));
    m[b.roofer] = g;
    return m;
  }, {}));
  // New data (crew clocked in, van left): re-render only when something changed
  useRefreshOnChange(20_000);

  useEffect(() => {
    let cancelled = false;
    const held = marks.current;
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      lib.current = ml;
      if (cancelled || !box.current) return;
      const map = new ml.Map({
        container: box.current,
        style: { version: 8, sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap contributors · routes OSRM" } }, layers: [{ id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.3 } }] },
        center: live.home, zoom: 9, attributionControl: { compact: true }, cooperativeGestures: true,
      });
      mapRef.current = map; // so it is removed even if the page closes before the map finishes loading
      map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      map.on("load", () => {
        map.addSource("routes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "routes-casing", type: "line", source: "routes", paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.85 }, layout: { "line-cap": "round", "line-join": "round" } });
        map.addLayer({ id: "routes", type: "line", source: "routes", paint: { "line-color": ["get", "color"], "line-width": 4, "line-dasharray": [2, 1.2] }, layout: { "line-cap": "round", "line-join": "round" } });
        addFxLayers(map);
        const el = document.createElement("div");
        el.textContent = "🏠"; el.title = "Your home"; el.style.cssText = "font-size:26px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.4))";
        new ml.Marker({ element: el }).setLngLat(live.home).addTo(map);
        setReady(true);
      });
    })();
    return () => { cancelled = true; mapRef.current?.remove(); mapRef.current = null; held.clear(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the map is built once; data updates below
  }, []);

  // Routes and fitting the view when the data changes
  const dataKey = `${crews.map((c) => c.id).join(",")}|${vans.map((d) => d.id + d.status).join(",")}|${live.booked.map((b) => b.id).join(",")}`;
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const features = [
      ...crews.map((c) => ({ type: "Feature" as const, properties: { color: c.color }, geometry: { type: "LineString" as const, coordinates: c.route } })),
      ...vans.filter((d) => d.status === "dispatched").map((d) => ({ type: "Feature" as const, properties: { color: d.supplier.color }, geometry: { type: "LineString" as const, coordinates: d.route } })),
    ];
    (map.getSource("routes") as GeoJSONSource).setData({ type: "FeatureCollection", features });
    const pts = [live.home, ...features.flatMap((f) => f.geometry.coordinates), ...live.booked.map((b) => b.from)];
    if (pts.length > 1) {
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: 50, maxZoom: 12, duration: 0 });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on what's shown
  }, [ready, dataKey]);

  // Moving markers: crew vans and material vans
  useEffect(() => {
    const map = mapRef.current;
    const ml = lib.current;
    if (!ready || !map || !ml) return;
    {
      const want = new Map<string, { pos: [number, number]; icon: string; color: string; title: string }>();
      for (const c of crews) { const w = crewWhere(c, now); if (w.stage < 2) want.set(`c${c.id}`, { pos: w.pos, icon: "🛠️", color: c.color, title: `${c.roofer} crew — ${w.label}` }); }
      for (const b of atBase) want.set(`b${b.roofer}`, { pos: b.from, icon: "🏢", color: b.color, title: `${b.roofer} — at their base in ${b.fromTown}` });
      for (const d of vans) { const w = whereIs(d, now); if (w.pos && d.status === "dispatched") want.set(`d${d.id}`, { pos: w.pos, icon: "🚚", color: d.supplier.color, title: `Materials from ${d.supplier.name} — ${w.label}` }); }
      for (const [k, m] of marks.current) if (!want.has(k)) { m.remove(); marks.current.delete(k); }
      for (const [k, v] of want) {
        let m = marks.current.get(k);
        if (!m) {
          const el = document.createElement("div");
          el.textContent = v.icon;
          el.style.cssText = `display:grid;place-items:center;width:34px;height:34px;border-radius:9999px;background:#fff;border:3px solid ${v.color};font-size:17px;box-shadow:0 2px 6px rgba(0,0,0,.35)`;
          m = new ml.Marker({ element: el, subpixelPositioning: true }).setLngLat(v.pos).addTo(map);
          marks.current.set(k, m);
        }
        m.getElement().title = v.title;
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- crews/vans are derived from live + now
  }, [ready, now, live]);

  // Live-run animation: crew van and material vans glide, the road ahead marches towards the house
  const fxTrips = useRef<FxTrip[]>([]);
  useEffect(() => {
    fxTrips.current = [
      ...crews.map((c) => ({ id: `c${c.id}`, color: c.color, route: c.route, at: (t: number) => { const w = crewWhere(c, t); return w.stage === 1 ? { pos: w.pos, progress: w.progress } : { pos: null, progress: 0 }; } })),
      ...vans.filter((d) => d.status === "dispatched").map((d) => ({ id: `d${d.id}`, color: d.supplier.color, route: d.route, at: (t: number) => { const w = whereIs(d, t); return { pos: w.pos, progress: w.progress }; } })),
    ];
  });
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    return runFx(map, () => fxTrips.current, () => marks.current);
  }, [ready]);

  const nothing = !crews.length && !vans.length && !live.booked.length;
  return (
    <div>
      <div ref={box} className="h-64 w-full overflow-hidden rounded-2xl ring-1 ring-edge sm:h-80 max-sm:[&_.maplibregl-ctrl-attrib]:text-[9px] max-sm:[&_.maplibregl-ctrl-attrib]:!p-0.5" role="img" aria-label="Map of your home, the roofing crew and material deliveries" />
      {nothing && <p className="mt-2 text-sm text-mute">Nothing on the road to you right now. When a crew is coming out or materials are on the way, you&apos;ll see them move here.</p>}
      <ul className="mt-3 space-y-3">
        {atBase.map((b) => (
          <li key={`b${b.roofer}`} className="rounded-2xl border border-edge p-3">
            <p className="flex flex-wrap items-center gap-2 text-sm"><span aria-hidden className="grid size-7 place-items-center rounded-lg text-white" style={{ background: b.color }}>🏢</span><b>{b.roofer}</b><span className="rounded-full bg-good-tint px-2 py-0.5 text-xs font-bold text-good">Accepted</span>{b.phone && <a href={`tel:${b.phone.replace(/\s/g, "")}`} className="ml-auto inline-flex min-h-10 items-center font-semibold text-brand">📞 Call</a>}</p>
            <p className="mt-1 text-sm text-mute">{b.reasons.join(" · ")} · based in {b.fromTown}. On the day you&apos;ll see the crew set off and move towards your home here.</p>
          </li>
        ))}
        {crews.map((c) => (
          <li key={c.id} className="rounded-2xl border border-edge p-3">
            <p className="mb-2 flex flex-wrap items-center gap-2 text-sm"><span aria-hidden className="grid size-7 place-items-center rounded-lg text-white" style={{ background: c.color }}>🛠️</span><b>{c.roofer}</b><span className="text-mute">{c.reason}</span>{c.phone && <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="ml-auto inline-flex min-h-10 items-center font-semibold text-brand">📞 Call</a>}</p>
            <CrewBar c={c} now={now} />
          </li>
        ))}
        {vans.map((d) => (
          <li key={d.id} className="rounded-2xl border border-edge p-3">
            <p className="mb-2 flex flex-wrap items-center gap-2 text-sm"><span aria-hidden className="grid size-7 place-items-center rounded-lg text-white" style={{ background: d.supplier.color }}>🚚</span><b>Materials from {d.supplier.name}</b><span className="text-mute">for {d.roofer.name}</span></p>
            <DeliveryStatusBar d={d} now={now} />
          </li>
        ))}
      </ul>
    </div>
  );
}
