"use client";
// Lorries coming in from manufacturers: depot → yard on a map, a status bar per delivery, what's on board,
// which yard bay it goes to and which roofer orders it's already reserved for.
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Map as MlMap, Marker as MlMarker, GeoJSONSource } from "maplibre-gl";
import type { InboundDelivery } from "@/lib/biz/inbound";
import { setInboundStage } from "@/lib/biz/inbound-actions";
import { addFxLayers, along, runFx, type FxTrip } from "./liveFx";

const hhmm = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
// Same text on the server and in every browser (toLocaleDateString punctuation differs between engines).
const day = (t: number | string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return `${p.weekday} ${p.day} ${p.month}`;
};
const n = (x: number) => x.toLocaleString("en-GB");
const field = "min-h-10 w-full rounded-lg border border-edge bg-card px-2 text-sm";

type Where = { pos: [number, number] | null; progress: number; label: string };
export function lorryAt(d: InboundDelivery, now: number): Where {
  if (d.stage === "arrived") return { pos: d.yard, progress: 1, label: `Arrived${d.arrivedAt ? ` ${day(d.arrivedAt)} ${hhmm(d.arrivedAt)}` : ""} — booked in` };
  if (d.stage !== "on_the_way" || !d.dispatchedAt) {
    const due = d.expectedAt ? `due ${day(d.expectedAt)}` : "date to follow";
    return { pos: null, progress: 0, label: d.stage === "confirmed" ? `Confirmed by ${d.vendor} — ${due}` : `Ordered — waiting for ${d.vendor} to confirm · ${due}` };
  }
  const dur = Math.max(30 * 60_000, (d.etaAt ?? d.dispatchedAt + d.minutes * 60_000) - d.dispatchedAt);
  const left = (f: number) => Math.max(1, Math.round(d.miles * (1 - f)));
  if (d.demo) {
    const f = Math.min(1, ((now - d.dispatchedAt) % (dur * 1.2)) / dur);
    const eta = now + (1 - f) * dur;
    return { pos: along(d.route, f), progress: f, label: f >= 1 ? "Pulling into the yard (demo lorry)" : `On the road · ETA ${day(eta)} ${hhmm(eta)} · ${n(left(f))} mi to go (demo lorry)` };
  }
  const f = (now - d.dispatchedAt) / dur;
  if (f >= 1) return { pos: d.yard, progress: 0.99, label: `Due since ${day(d.dispatchedAt + dur)} ${hhmm(d.dispatchedAt + dur)} — book it in when it's unloaded` };
  const eta = d.dispatchedAt + dur;
  return { pos: along(d.route, f), progress: f, label: `On the road · ETA ${day(eta)} ${hhmm(eta)}${d.etaAt ? "" : " (estimated)"} · ${n(left(f))} mi to go` };
}

const STEPS = [{ k: "ordered", l: "Ordered" }, { k: "confirmed", l: "Confirmed" }, { k: "on_the_way", l: "On the road" }, { k: "arrived", l: "In the yard" }];
const RANK: Record<string, number> = { ordered: 1, confirmed: 2, on_the_way: 3, arrived: 4 };

export function InboundStatusBar({ d, now }: { d: InboundDelivery; now: number }) {
  const w = lorryAt(d, now);
  const r = RANK[d.stage] ?? 0;
  return (
    <div>
      <ol className="grid grid-cols-4 gap-1 text-[10px] font-semibold sm:text-xs">
        {STEPS.map((s, i) => {
          const done = r >= i + 1 && !(s.k === "on_the_way" && d.stage === "on_the_way");
          const active = !done && r === i && d.stage !== "on_the_way";
          const width = done ? "100%" : s.k === "on_the_way" && d.stage === "on_the_way" ? `${Math.max(6, Math.round(w.progress * 100))}%` : active ? "15%" : "0%";
          return (
            <li key={s.k} className="min-w-0">
              <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div suppressHydrationWarning className={`h-2 rounded-full ${done ? "bg-brand" : "bg-amber-500"}`} style={{ width }} /></div>
              <div className={`mt-1 truncate ${done || (s.k === "on_the_way" && d.stage === "on_the_way") ? "text-ink" : "text-mute"}`}>{s.l}</div>
            </li>
          );
        })}
      </ol>
      <p suppressHydrationWarning className="mt-1 text-xs text-mute">{w.label}</p>
    </div>
  );
}

function StageForm({ d, onDone }: { d: InboundDelivery; onDone: () => void }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const [mode, setMode] = useState<"" | "confirmed" | "on_the_way">("");
  const send = (fd: FormData) => start(async () => {
    setErr("");
    const r = await setInboundStage(d.id, mode as "confirmed" | "on_the_way", { expectedAt: String(fd.get("expectedAt") ?? ""), etaAt: fd.get("etaAt") ? new Date(String(fd.get("etaAt"))).toISOString() : "", haulier: String(fd.get("haulier") ?? ""), vehicle: String(fd.get("vehicle") ?? "") });
    if (!r.ok) setErr(r.error); else { setMode(""); onDone(); }
  });
  if (d.stage === "arrived" || d.stage === "on_the_way") return null;
  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-2">
        {d.stage === "ordered" && <button type="button" onClick={() => setMode(mode === "confirmed" ? "" : "confirmed")} className="inline-flex min-h-10 items-center rounded-lg border border-edge px-3 text-sm font-semibold">✓ {d.vendor} confirmed</button>}
        <button type="button" onClick={() => setMode(mode === "on_the_way" ? "" : "on_the_way")} className="inline-flex min-h-10 items-center rounded-lg bg-brand px-3 text-sm font-semibold text-white">🚛 Lorry has left</button>
      </div>
      {mode && (
        <form action={send} className="grid grid-cols-1 gap-2 rounded-lg border border-edge p-2 sm:grid-cols-2">
          {mode === "confirmed" ? (
            <label className="text-xs font-semibold sm:col-span-2">Delivery date they confirmed<input type="date" name="expectedAt" defaultValue={d.expectedAt} className={field} /></label>
          ) : (
            <>
              <label className="text-xs font-semibold sm:col-span-2">Arriving (if they gave a time)<input type="datetime-local" name="etaAt" className={field} /></label>
              <label className="text-xs font-semibold">Haulier<input name="haulier" placeholder="e.g. their own fleet" className={field} /></label>
              <label className="text-xs font-semibold">Lorry reg<input name="vehicle" placeholder="optional" className={field} /></label>
            </>
          )}
          <button disabled={pending} className="inline-flex min-h-10 items-center justify-center rounded-lg bg-brand px-3 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2">{pending ? "Saving…" : mode === "confirmed" ? "Save — tell the yard" : "Save — tell the yard and waiting roofers"}</button>
          {err && <p className="text-sm text-bad sm:col-span-2">{err}</p>}
        </form>
      )}
    </div>
  );
}

export function InboundTracker({ initial, canUpdate, yardName }: { initial: InboundDelivery[]; canUpdate: boolean; yardName: string }) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [seen, setSeen] = useState(initial);
  if (initial !== seen) { setSeen(initial); setData(initial); }
  const [now, setNow] = useState(() => Date.now());
  const [sel, setSel] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "road">("all");
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const lorries = useRef(new Map<string, MlMarker>());
  const [ready, setReady] = useState(false);

  const refresh = () => fetch("/api/inbound", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.inbound) setData(j.inbound); }).catch(() => {});
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) refresh(); }, 30_000); return () => clearInterval(t); }, []);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const shown = useMemo(() => data.filter((d) => filter === "all" || d.stage === "on_the_way"), [data, filter]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      if (cancelled || !box.current) return;
      const map = new ml.Map({
        container: box.current,
        style: { version: 8, sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap contributors · routes OSRM" } }, layers: [{ id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.3 } }] },
        center: [-2.8, 54.2], zoom: 5.5, attributionControl: { compact: true },
      });
      map.addControl(new ml.NavigationControl(), "top-right");
      map.on("load", () => {
        map.addSource("routes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "routes-casing", type: "line", source: "routes", paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.8 }, layout: { "line-cap": "round", "line-join": "round" } });
        map.addLayer({ id: "routes", type: "line", source: "routes", paint: { "line-color": ["get", "color"], "line-width": ["case", ["get", "sel"], 6, 4], "line-dasharray": ["case", ["get", "moving"], ["literal", [1, 0]], ["literal", [2, 1.5]]], "line-opacity": ["case", ["get", "moving"], 1, 0.6] }, layout: { "line-cap": "round", "line-join": "round" } });
        addFxLayers(map);
        map.addSource("pins", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "depots", type: "circle", source: "pins", filter: ["==", ["get", "kind"], "depot"], paint: { "circle-radius": 8, "circle-color": ["get", "color"], "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
        map.addLayer({ id: "yard", type: "circle", source: "pins", filter: ["==", ["get", "kind"], "yard"], paint: { "circle-radius": 11, "circle-color": "#0f766e", "circle-stroke-color": "#fff", "circle-stroke-width": 3 } });
        map.on("click", "depots", (e) => { const id = e.features?.[0]?.properties?.id; if (id) setSel(String(id)); });
        const tip = new ml.Popup({ closeButton: false, offset: 12 });
        for (const layer of ["depots", "yard"]) {
          map.on("mouseenter", layer, (e) => { map.getCanvas().style.cursor = "pointer"; const f = e.features?.[0]; if (f) tip.setLngLat(e.lngLat).setText(String(f.properties?.label ?? "")).addTo(map); });
          map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; tip.remove(); });
        }
        mapRef.current = map;
        setReady(true);
      });
    })();
    const marks = lorries.current;
    return () => { cancelled = true; marks.forEach((m) => m.remove()); marks.clear(); mapRef.current?.remove(); mapRef.current = null; };
  }, []);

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

  // Routes, depots and the yard
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource("routes") as GeoJSONSource).setData({ type: "FeatureCollection", features: shown.filter((d) => d.stage !== "arrived").map((d) => ({ type: "Feature", properties: { color: d.color, sel: d.id === sel, moving: d.stage === "on_the_way" }, geometry: { type: "LineString", coordinates: d.route } })) });
    const yard = shown[0]?.yard ?? data[0]?.yard;
    (map.getSource("pins") as GeoJSONSource).setData({ type: "FeatureCollection", features: [
      ...shown.map((d) => ({ type: "Feature" as const, properties: { kind: "depot", id: d.id, color: d.color, label: `${d.vendor} — ${d.depot}` }, geometry: { type: "Point" as const, coordinates: d.from } })),
      ...(yard ? [{ type: "Feature" as const, properties: { kind: "yard", label: `${yardName} yard` }, geometry: { type: "Point" as const, coordinates: yard } }] : []),
    ] });
    if (shown.length && !sel) {
      const pts = shown.filter((d) => d.mode === "road").flatMap((d) => [d.from, d.yard]);
      if (pts.length) {
        const lng = pts.map((p) => p[0]), lat = pts.map((p) => p[1]);
        map.fitBounds([[Math.min(...lng) - 0.3, Math.min(...lat) - 0.2], [Math.max(...lng) + 0.3, Math.max(...lat) + 0.2]], { padding: { top: 70, bottom: 40, left: 40, right: 50 }, maxZoom: 10, duration: 600 });
      }
    }
  }, [shown, data, ready, sel, yardName]);

  // Lorries
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      const live = new Set<string>();
      for (const [i, d] of shown.entries()) {
        const w = lorryAt(d, now);
        if (!w.pos || d.stage !== "on_the_way") continue;
        live.add(d.id);
        let m = lorries.current.get(d.id);
        if (!m) {
          const el = document.createElement("button");
          el.type = "button";
          el.setAttribute("aria-label", `Lorry for ${d.id} from ${d.vendor}`);
          el.onclick = () => setSel(d.id);
          m = new ml.Marker({ element: el, subpixelPositioning: true, anchor: i % 2 ? "top" : "bottom", offset: [0, i % 2 ? 4 : -4] }).setLngLat(w.pos).addTo(map);
          lorries.current.set(d.id, m);
        }
        m.getElement().innerHTML = `<div class="flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-bold text-white shadow-lg ring-2 ring-white ${d.id === sel ? "scale-110" : ""}" style="background:${d.color}">${d.mode === "sea" ? "🚢" : "🚛"} ${d.vendor}</div>`;
      }
      for (const [id, m] of lorries.current) if (!live.has(id)) { m.remove(); lorries.current.delete(id); }
    })();
  }, [shown, now, ready, sel]);

  // Live-run animation: lorries glide along the road, road ahead marches towards the yard
  const fxTrips = useRef<FxTrip[]>([]);
  useEffect(() => {
    fxTrips.current = shown.filter((d) => d.stage === "on_the_way").map((d) => ({ id: d.id, color: d.color, route: d.route, at: (t: number) => lorryAt(d, t) }));
  });
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    return runFx(map, () => fxTrips.current, () => lorries.current);
  }, [ready]);

  useEffect(() => {
    const map = mapRef.current;
    const d = data.find((x) => x.id === sel);
    if (!map || !ready || !d) return;
    const lng = d.route.map((p) => p[0]), lat = d.route.map((p) => p[1]);
    map.fitBounds([[Math.min(...lng) - 0.1, Math.min(...lat) - 0.08], [Math.max(...lng) + 0.1, Math.max(...lat) + 0.08]], { padding: 50, maxZoom: 11, duration: 700 });
  }, [sel, ready, data]);

  const onRoad = shown.filter((d) => d.stage === "on_the_way").length;
  const units = shown.filter((d) => d.stage !== "arrived").reduce((s, d) => s + d.units, 0);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="relative h-[52vh] min-h-[340px] overflow-hidden rounded-xl border border-edge bg-slate-200 shadow-sm">
        <div className="absolute inset-0"><div ref={box} className="h-full w-full" /></div>
        <div className="absolute left-2 top-2 z-[3] rounded-lg bg-white/90 px-2.5 py-1.5 text-xs shadow backdrop-blur">
          <b>{onRoad}</b> on the road · {shown.filter((d) => d.stage === "confirmed" || d.stage === "ordered").length} booked · {n(units)} units coming
        </div>
      </div>
      <aside className="min-w-0">
        <div className="mb-2 flex gap-1.5">
          {(["all", "road"] as const).map((f) => <button key={f} onClick={() => setFilter(f)} className={`inline-flex min-h-10 items-center rounded-full px-3 text-xs font-semibold ring-1 ${filter === f ? "bg-slate-900 text-white ring-slate-900" : "bg-white ring-slate-300"}`}>{f === "road" ? "On the road now" : "All coming in"}</button>)}
        </div>
        <ul className="max-h-[52vh] space-y-2 overflow-auto pr-1">
          {shown.length ? shown.map((d) => (
            <li key={d.id} className={`rounded-xl border bg-card p-3 shadow-sm ${d.id === sel ? "border-brand ring-2 ring-brand/30" : "border-edge"}`}>
              <button type="button" onClick={() => setSel(sel === d.id ? null : d.id)} className="w-full text-left">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <b>{d.id}</b><span className="font-semibold" style={{ color: d.color }}>{d.vendor}</span>
                  <span className="ml-auto text-xs text-mute">{d.mode === "sea" ? "sea + road" : `${n(d.miles)} mi · ~${Math.round(d.minutes / 60 * 10) / 10} h`}</span>
                </div>
                <div className="mb-2 truncate text-xs text-mute">{n(d.units)} units · from {d.depot}</div>
                <InboundStatusBar d={d} now={now} />
              </button>
              {d.id === sel && (
                <div className="mt-2 border-t border-edge pt-2 text-sm">
                  {(d.haulier || d.vehicle) && <p className="text-xs text-mute">🚛 {[d.haulier, d.vehicle].filter(Boolean).join(" · ")}</p>}
                  {!d.confirmedDepot && <p className="text-xs text-warn">Depot location is an estimate — confirm it with the {d.vendor} rep.</p>}
                  <div className="mt-1 text-xs font-semibold uppercase tracking-wide text-mute">On board → where it goes</div>
                  <ul className="mt-1 space-y-1.5">
                    {d.lines.map((l) => {
                      const res = l.reserved.reduce((s, r) => s + r.qty, 0);
                      return (
                        <li key={l.sku}>
                          <div className="flex gap-2"><span className="min-w-0 flex-1"><b className="tabular">{n(l.qty)} {l.unit}{l.qty === 1 ? "" : "s"}</b> {l.name}</span><span className="shrink-0 rounded bg-slate-100 px-1.5 text-xs font-semibold text-slate-700">{l.bay || "no bay"}</span></div>
                          <div className="text-xs text-mute">{res ? <>Reserved {n(res)} for {l.reserved.map((r) => <span key={r.orderId} className="mr-1 font-semibold" style={{ color: r.color }}>{r.orderId} {r.roofer}</span>)}· {n(l.qty - res)} to yard stock</> : "All to yard stock"}</div>
                        </li>
                      );
                    })}
                  </ul>
                  {canUpdate && <StageForm d={d} onDone={() => { refresh(); router.refresh(); }} />}
                </div>
              )}
            </li>
          )) : <li className="rounded-xl border border-edge bg-card p-4 text-sm text-mute">Nothing coming in from manufacturers right now. Approve purchase orders on the Reorder page.</li>}
        </ul>
      </aside>
    </div>
  );
}
