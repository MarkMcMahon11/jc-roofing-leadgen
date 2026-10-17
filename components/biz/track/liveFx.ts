// Live-run animation shared by every map (supplier/roofer vans, inbound lorries, the homeowner's crew and vans):
// vehicles glide smoothly every frame instead of jumping each second, the road already driven is drawn solid, the road
// ahead "marches" towards the destination, and a light pulse runs from the vehicle to where it's going.
// Pauses while the tab is hidden; with reduced motion it only moves the vehicles once a second.
import type { Map as MlMap, Marker as MlMarker, GeoJSONSource } from "maplibre-gl";

export type LngLat = [number, number];
export type FxTrip = { id: string; color: string; route: LngLat[]; at: (t: number) => { pos: LngLat | null; progress: number } };

const segs = (coords: LngLat[]) => {
  const out: number[] = [];
  for (let i = 1; i < coords.length; i++) out.push(Math.hypot(coords[i][0] - coords[i - 1][0], (coords[i][1] - coords[i - 1][1]) * 1.7));
  return out;
};

/** Point along a polyline at fraction f (0–1). */
export function along(coords: LngLat[], f: number): LngLat {
  return splitAt(coords, f).pos;
}

/** The route cut at fraction f: the part already driven, the part still ahead, and the point between them. */
export function splitAt(coords: LngLat[], f: number): { done: LngLat[]; ahead: LngLat[]; pos: LngLat } {
  if (coords.length < 2) return { done: coords, ahead: coords, pos: coords[0] };
  const seg = segs(coords);
  const total = seg.reduce((a, b) => a + b, 0);
  let target = Math.max(0, Math.min(1, f)) * total;
  for (let i = 0; i < seg.length; i++) {
    if (target <= seg[i]) {
      const t = seg[i] ? target / seg[i] : 0;
      const pos: LngLat = [coords[i][0] + (coords[i + 1][0] - coords[i][0]) * t, coords[i][1] + (coords[i + 1][1] - coords[i][1]) * t];
      return { done: [...coords.slice(0, i + 1), pos], ahead: [pos, ...coords.slice(i + 1)], pos };
    }
    target -= seg[i];
  }
  const end = coords[coords.length - 1];
  return { done: coords, ahead: [end, end], pos: end };
}

// MapLibre's "animated line" dash steps: shifting these makes the dashes march along the line
const DASH: number[][] = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];
const empty = { type: "FeatureCollection" as const, features: [] };

/** Add the animation layers (call inside map "load", after the base route layers). */
export function addFxLayers(map: MlMap) {
  map.addSource("fx-trail", { type: "geojson", data: empty });
  map.addSource("fx-ahead", { type: "geojson", data: empty });
  map.addSource("fx-comet", { type: "geojson", data: empty });
  map.addLayer({ id: "fx-trail-casing", type: "line", source: "fx-trail", paint: { "line-color": "#ffffff", "line-width": 9, "line-opacity": 0.9 }, layout: { "line-cap": "round", "line-join": "round" } });
  map.addLayer({ id: "fx-trail", type: "line", source: "fx-trail", paint: { "line-color": ["get", "color"], "line-width": 5 }, layout: { "line-cap": "round", "line-join": "round" } });
  map.addLayer({ id: "fx-ahead", type: "line", source: "fx-ahead", paint: { "line-color": ["get", "color"], "line-width": 4, "line-dasharray": DASH[0] }, layout: { "line-cap": "round", "line-join": "round" } });
  map.addLayer({ id: "fx-comet-glow", type: "circle", source: "fx-comet", paint: { "circle-radius": 13, "circle-color": ["get", "color"], "circle-blur": 1, "circle-opacity": ["*", 0.55, ["get", "o"]] } });
  map.addLayer({ id: "fx-comet", type: "circle", source: "fx-comet", paint: { "circle-radius": 4.5, "circle-color": "#ffffff", "circle-stroke-color": ["get", "color"], "circle-stroke-width": 2, "circle-opacity": ["get", "o"], "circle-stroke-opacity": ["get", "o"] } });
}

/**
 * Start the animation. `trips` and `markers` are read every frame, so pass functions over refs that the component keeps
 * up to date. Returns a stop function.
 */
export function runFx(map: MlMap, trips: () => FxTrip[], markers: () => Map<string, MlMarker>): () => void {
  const still = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let raf = 0, lastLines = 0, lastDash = 0, lastComet = 0, step = 0, lastMove = 0, stopped = false;
  const frame = () => {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden || !map.getSource("fx-trail")) return;
    const t = Date.now();
    if (still && t - lastMove < 1000) return;
    lastMove = t;
    const list = trips();
    const where = list.map((x) => ({ x, w: x.at(t) }));
    const mk = markers();
    for (const { x, w } of where) {
      if (!w.pos) continue;
      const m = mk.get(x.id);
      if (m) { m.setLngLat(w.pos); m.getElement().classList.add("rl-moving"); }
    }
    if (t - lastLines > 1000) { // driven / ahead split: once a second is plenty
      lastLines = t;
      const parts = where.filter(({ w }) => w.pos).map(({ x, w }) => ({ x, s: splitAt(x.route, w.progress) }));
      (map.getSource("fx-trail") as GeoJSONSource).setData({ type: "FeatureCollection", features: parts.map(({ x, s }) => ({ type: "Feature", properties: { color: x.color }, geometry: { type: "LineString", coordinates: s.done } })) });
      (map.getSource("fx-ahead") as GeoJSONSource).setData({ type: "FeatureCollection", features: parts.map(({ x, s }) => ({ type: "Feature", properties: { color: x.color }, geometry: { type: "LineString", coordinates: s.ahead } })) });
    }
    if (still) return;
    if (t - lastDash > 70) { lastDash = t; step = (step + 1) % DASH.length; map.setPaintProperty("fx-ahead", "line-dasharray", DASH[step]); }
    if (t - lastComet > 33) { // a pulse of light running from the vehicle to the destination, every 2.4 s
      lastComet = t;
      const phase = (t % 2400) / 2400;
      (map.getSource("fx-comet") as GeoJSONSource).setData({ type: "FeatureCollection", features: where.filter(({ w }) => w.pos && w.progress < 0.995).map(({ x, w }) => ({ type: "Feature", properties: { color: x.color, o: phase < 0.85 ? 1 : (1 - phase) / 0.15 }, geometry: { type: "Point", coordinates: along(x.route, w.progress + (1 - w.progress) * phase) } })) });
    }
  };
  raf = requestAnimationFrame(frame);
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    for (const id of ["fx-trail", "fx-ahead", "fx-comet"]) try { (map.getSource(id) as GeoJSONSource | undefined)?.setData(empty); } catch { /* map gone */ }
  };
}
