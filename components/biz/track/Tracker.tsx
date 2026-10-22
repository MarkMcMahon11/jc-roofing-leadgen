"use client";
// Live delivery tracker: yards, job sites, road routes and vans on a map, with a status bar per delivery.
// Van position = the driver's live GPS when shared, otherwise estimated from when it left and the route's drive time.
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MlMap, Marker as MlMarker, GeoJSONSource } from "maplibre-gl";
import type { TrackedDelivery } from "@/lib/biz/tracking";
import { addFxLayers, along, runFx, type FxTrip } from "./liveFx";

const hhmm = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const DAY = 86_400_000;

export { along };

export type Where = { pos: [number, number] | null; progress: number; eta?: number; label: string; source: "gps" | "estimate" | "demo" | "none" };

/** Where the van is now and how far along the trip. */
export function whereIs(d: TrackedDelivery, now: number): Where {
  if (d.status === "delivered" || d.status === "collected") return { pos: d.site, progress: 1, label: `Delivered${d.deliveredAt ? ` ${hhmm(d.deliveredAt)}` : ""}${d.podName ? ` · received by ${d.podName}` : ""}`, source: "none" };
  if (d.status === "dispatched" && d.receivedBy) return { pos: d.site, progress: 0.99, label: `📦 Received on site by ${d.receivedBy}${d.receivedAt ? ` at ${hhmm(d.receivedAt)}` : ""} — waiting for the yard to sign it off`, source: "none" };
  if (d.status !== "dispatched" || !d.departedAt) {
    const label = d.status === "ready" ? "Picked — waiting to be loaded" : d.status === "picking" ? "Being picked in the yard" : d.status === "accepted" ? "Accepted — waiting to be picked" : "New order";
    return { pos: null, progress: 0, label, source: "none" };
  }
  const dur = d.minutes * 60_000;
  if (d.gps) {
    // Closest point on the route to the GPS fix gives the progress.
    let best = 0, bd = Infinity;
    for (let i = 0; i <= 40; i++) {
      const p = along(d.route, i / 40);
      const dd = (p[0] - d.gps.lng) ** 2 + ((p[1] - d.gps.lat) * 1.7) ** 2;
      if (dd < bd) { bd = dd; best = i / 40; }
    }
    const eta = now + (1 - best) * dur;
    return { pos: [d.gps.lng, d.gps.lat], progress: best, eta, label: `On the way · ETA ${hhmm(eta)} · ${Math.max(0.1, Math.round(d.miles * (1 - best) * 10) / 10)} mi to go`, source: "gps" };
  }
  if (d.demo) {
    const cycle = dur * 1.25;
    const f = Math.min(1, ((now - d.departedAt) % cycle) / dur);
    const eta = now + (1 - f) * dur;
    return { pos: along(d.route, f), progress: f, eta, label: f >= 1 ? "Arriving at site (demo van)" : `On the way · ETA ${hhmm(eta)} · ${Math.max(0.1, Math.round(d.miles * (1 - f) * 10) / 10)} mi to go (demo van)`, source: "demo" };
  }
  const f = (now - d.departedAt) / dur;
  if (f >= 1) return { pos: d.site, progress: 0.99, label: `Due at site since ${hhmm(d.departedAt + dur)} — waiting for the driver to mark it delivered`, source: "estimate" };
  const eta = d.departedAt + dur;
  return { pos: along(d.route, f), progress: f, eta, label: `On the way · ETA ${hhmm(eta)} (estimated) · ${Math.round(d.miles * (1 - f) * 10) / 10} mi to go`, source: "estimate" };
}

/** Accepted → Picked → On the way (with progress) → Delivered. */
export function DeliveryStatusBar({ d, now }: { d: TrackedDelivery; now: number }) {
  const w = whereIs(d, now);
  const onWay = d.status === "dispatched";
  return (
    <div>
      <ol className="grid grid-cols-4 gap-1 text-[10px] font-semibold sm:text-xs">
        {d.steps.map((s, i) => {
          const active = !s.done && (i === 0 || d.steps[i - 1].done);
          return (
            <li key={s.key} className="min-w-0">
              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <div className={`h-2 rounded-full ${s.done ? "bg-brand" : "bg-amber-500"}`} style={{ width: s.done ? "100%" : active && s.key === "delivered" && onWay ? `${Math.round(w.progress * 100)}%` : active ? "15%" : "0%" }} />
              </div>
              <div className={`mt-1 truncate ${s.done ? "text-ink" : "text-mute"}`}>{s.label}</div>
                {s.at && s.done && <div className="tabular text-[10px] font-normal text-mute">{hhmm(Date.parse(s.at))}</div>}
            </li>
          );
        })}
      </ol>
      <p className={`mt-1 text-xs ${w.source === "gps" ? "text-good" : "text-mute"}`}>{w.source === "gps" ? "📍 Live GPS · " : ""}{w.label}</p>
    </div>
  );
}

export function Tracker({ initial, side, single = false, compact = false }: { initial: TrackedDelivery[]; side: "supplier" | "roofer" | "platform"; single?: boolean; compact?: boolean }) {
  const [data, setData] = useState(initial);
  // Follow fresh server data (e.g. right after "Send out" the page re-renders with the order on the road)
  const [seen, setSeen] = useState(initial);
  if (initial !== seen) { setSeen(initial); setData(initial); }
  const [now, setNow] = useState(() => Date.now());
  const [sel, setSel] = useState<string | null>(single ? initial[0]?.id ?? null : null);
  const [filter, setFilter] = useState<"road" | "all">("all");
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const vans = useRef(new Map<string, MlMarker>());
  const [ready, setReady] = useState(false);

  // Refresh from the server every 20 s; move vans every second.
  useEffect(() => {
    if (single) return;
    const t = setInterval(() => fetch("/api/tracking", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.deliveries) setData(j.deliveries); }).catch(() => {}), 20_000);
    return () => clearInterval(t);
  }, [single]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  // "Active": everything ordered and not yet delivered, plus today's deliveries. "On the road": vans out now.
  const shown = useMemo(() => data.filter((d) => (filter === "all" ? d.status !== "delivered" || now - (d.deliveredAt ?? 0) < DAY : d.status === "dispatched")), [data, filter, now]);

  // Map setup
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      if (cancelled || !box.current) return;
      const map = new ml.Map({
        container: box.current,
        style: { version: 8, sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap contributors · routes OSRM" } }, layers: [{ id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.3 } }] },
        center: [-3.8, 55.05], zoom: 8, attributionControl: { compact: true },
      });
      map.addControl(new ml.NavigationControl(), "top-right");
      map.on("load", () => {
        map.addSource("routes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "routes-casing", type: "line", source: "routes", paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.8 }, layout: { "line-cap": "round", "line-join": "round" } });
        map.addLayer({ id: "routes", type: "line", source: "routes", paint: { "line-color": ["get", "color"], "line-width": ["case", ["get", "sel"], 6, 4], "line-dasharray": ["case", ["get", "done"], ["literal", [1, 0]], ["literal", [2, 1.2]]] }, layout: { "line-cap": "round", "line-join": "round" } });
        addFxLayers(map);
        map.addSource("pins", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "sites", type: "circle", source: "pins", filter: ["==", ["get", "kind"], "site"], paint: { "circle-radius": 7, "circle-color": ["get", "color"], "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
        map.addLayer({ id: "yards", type: "circle", source: "pins", filter: ["==", ["get", "kind"], "yard"], paint: { "circle-radius": 10, "circle-color": ["get", "color"], "circle-stroke-color": "#fff", "circle-stroke-width": 3 } });
        map.on("click", "sites", (e) => { const id = e.features?.[0]?.properties?.id; if (id) setSel(String(id)); });
        const tip = new ml.Popup({ closeButton: false, offset: 12 });
        for (const layer of ["sites", "yards"]) {
          map.on("mouseenter", layer, (e) => { map.getCanvas().style.cursor = "pointer"; const f = e.features?.[0]; if (f) tip.setLngLat(e.lngLat).setText(String(f.properties?.label ?? "")).addTo(map); });
          map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; tip.remove(); });
        }
        mapRef.current = map;
        setReady(true);
      });
    })();
    const vanMap = vans.current;
    return () => { cancelled = true; vanMap.forEach((m) => m.remove()); vanMap.clear(); mapRef.current?.remove(); mapRef.current = null; };
  }, []);

  // Dim the base map in the dark theme
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const paint = () => {
      const dark = document.documentElement.classList.contains("dark");
      map.setPaintProperty("osm", "raster-brightness-max", dark ? 0.5 : 1);
      map.setPaintProperty("osm", "raster-saturation", dark ? -0.6 : -0.3);
    };
    paint();
    const mo = new MutationObserver(paint);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, [ready]);

  // Routes, sites, yards
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const routeColor = (d: TrackedDelivery) => (side === "supplier" ? d.roofer.color : d.supplier.color);
    (map.getSource("routes") as GeoJSONSource).setData({ type: "FeatureCollection", features: shown.map((d) => ({ type: "Feature", properties: { color: routeColor(d), sel: d.id === sel, done: d.status === "delivered" }, geometry: { type: "LineString", coordinates: d.route } })) });
    const yards = new Map<string, { pos: [number, number]; color: string; name: string }>();
    shown.forEach((d) => yards.set(d.supplier.name, { pos: d.yard, color: d.supplier.color, name: `${d.supplier.name} yard` }));
    (map.getSource("pins") as GeoJSONSource).setData({ type: "FeatureCollection", features: [
      ...shown.map((d) => ({ type: "Feature" as const, properties: { kind: "site", id: d.id, color: d.status === "delivered" ? "#16a34a" : routeColor(d), label: side === "supplier" ? `${d.id} · ${d.roofer.name}` : d.id }, geometry: { type: "Point" as const, coordinates: d.site } })),
      ...[...yards.values()].map((y) => ({ type: "Feature" as const, properties: { kind: "yard", color: y.color, label: y.name }, geometry: { type: "Point" as const, coordinates: y.pos } })),
    ] });
    if (shown.length && !sel) {
      const pts = shown.flatMap((d) => [d.yard, d.site]);
      const lng = pts.map((p) => p[0]), lat = pts.map((p) => p[1]);
      map.fitBounds([[Math.min(...lng) - 0.05, Math.min(...lat) - 0.04], [Math.max(...lng) + 0.05, Math.max(...lat) + 0.04]], { padding: 40, maxZoom: 11, duration: 600 });
    }
  }, [shown, ready, sel, side]);

  // Vans
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      const live = new Set<string>();
      for (const d of shown) {
        const w = whereIs(d, now);
        if (!w.pos || d.status !== "dispatched") continue;
        live.add(d.id);
        let m = vans.current.get(d.id);
        if (!m) {
          const el = document.createElement("button");
          el.type = "button";
          el.setAttribute("aria-label", `Van for ${d.id}`);
          el.onclick = () => setSel(d.id);
          m = new ml.Marker({ element: el, subpixelPositioning: true }).setLngLat(w.pos).addTo(map);
          vans.current.set(d.id, m);
        }
        m.getElement().innerHTML = `<div class="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold text-white shadow-lg ring-2 ring-white ${d.id === sel ? "scale-110" : ""}" style="background:${d.supplier.color}">🚚 ${d.van ?? d.id}${d.driver ? ` · ${d.driver.split(" ")[0]}` : ""}${w.source === "gps" ? " · GPS" : ""}</div>`;
      }
      for (const [id, m] of vans.current) if (!live.has(id)) { m.remove(); vans.current.delete(id); }
    })();
  }, [shown, now, ready, sel]);

  // Live-run animation: vans glide, road ahead marches, a light pulse runs to the site
  const fxTrips = useRef<FxTrip[]>([]);
  useEffect(() => {
    fxTrips.current = shown.filter((d) => d.status === "dispatched").map((d) => ({ id: d.id, color: side === "supplier" ? d.roofer.color : d.supplier.color, route: d.route, at: (t: number) => whereIs(d, t) }));
  });
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    return runFx(map, () => fxTrips.current, () => vans.current);
  }, [ready]);

  // Zoom to the selected delivery
  useEffect(() => {
    const map = mapRef.current;
    const d = data.find((x) => x.id === sel);
    if (!map || !ready || !d) return;
    const lng = d.route.map((p) => p[0]), lat = d.route.map((p) => p[1]);
    map.fitBounds([[Math.min(...lng) - 0.02, Math.min(...lat) - 0.015], [Math.max(...lng) + 0.02, Math.max(...lat) + 0.015]], { padding: 50, maxZoom: 13, duration: 700 });
  }, [sel, ready, data]);

  const onWay = shown.filter((d) => d.status === "dispatched").length;
  const selD = data.find((d) => d.id === sel);
  const base = side === "supplier" ? "/s/orders" : side === "roofer" ? "/r/orders" : "/admin/orders";

  return (
    <div className={single ? "space-y-3" : "grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]"}>
      <div className="min-w-0">
        <div className={`relative overflow-hidden rounded-xl border border-edge bg-slate-200 shadow-sm ${single ? "h-64" : compact ? "h-72" : "h-[58vh] min-h-[360px]"}`}>
          <div className="absolute inset-0"><div ref={box} className="h-full w-full" /></div>
          {!single && (
            <div className="absolute left-2 top-2 z-[3] rounded-lg bg-white/90 px-2.5 py-1.5 text-xs shadow backdrop-blur">
              <b>{onWay}</b> on the way · {shown.filter((d) => d.status === "ready").length} loading · {shown.filter((d) => d.status === "delivered").length} delivered today
            </div>
          )}
        </div>
        {selD && single && <div className="mt-2"><DeliveryStatusBar d={selD} now={now} /></div>}
      </div>
      {!single && (
        <aside className="min-w-0">
          {!compact && <div className="mb-2 flex gap-1.5">
            {(["all", "road"] as const).map((f) => <button key={f} onClick={() => setFilter(f)} className={`inline-flex min-h-10 items-center rounded-full px-3 text-xs font-semibold ring-1 ${filter === f ? "bg-slate-900 text-white ring-slate-900" : "bg-white ring-slate-300"}`}>{f === "road" ? "On the road now" : "All active"}</button>)}
          </div>}
          <ul className={`space-y-2 overflow-auto pr-1 ${compact ? "max-h-72" : "max-h-[58vh]"}`}>
            {shown.length ? (compact ? shown.slice(0, 3) : shown).map((d) => (
              <li key={d.id}>
                <button type="button" onClick={() => setSel(sel === d.id ? null : d.id)} className={`w-full rounded-xl border bg-card p-3 text-left shadow-sm ${d.id === sel ? "border-brand ring-2 ring-brand/30" : "border-edge"}`}>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <b>{d.id}</b>
                    <span className="font-medium" style={{ color: side === "supplier" ? d.roofer.color : d.supplier.color }}>{side === "supplier" ? d.roofer.name : d.supplier.name}</span>
                    {d.driver && <span className="text-xs text-mute">🚚 {d.driver}</span>}<span className="ml-auto text-xs text-mute">{d.miles} mi · ~{d.minutes} min</span>
                  </div>
                  <div className="mb-2 truncate text-xs text-mute">{d.jobRef} · {d.siteAddress}</div>
                  <DeliveryStatusBar d={d} now={now} />
                </button>
                {d.id === sel && <a href={`${base}/${d.id}`} className="mt-1 inline-flex min-h-10 items-center px-1 text-sm font-semibold text-brand">Open order →</a>}
              </li>
            )) : <li className="rounded-xl border border-edge bg-card p-4 text-sm text-mute">No deliveries here right now.</li>}
          </ul>
          {compact && <a href={side === "supplier" ? "/s/deliveries" : "/r/deliveries"} className="mt-1 inline-flex min-h-10 items-center text-sm font-semibold text-brand">{shown.length > 3 ? `All ${shown.length} deliveries →` : "All deliveries →"}</a>}
        </aside>
      )}
    </div>
  );
}
