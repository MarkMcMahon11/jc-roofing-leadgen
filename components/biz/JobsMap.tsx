"use client";
// Job site map: every job pinned and named; tap a pin to see the job's details without leaving the page.
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Map as MlMap, Marker as MlMarker } from "maplibre-gl";
import type { SiteStatus } from "@/lib/biz/sitematerials";
import { RestockPanel } from "./RestockPanel";

export type JobPin = {
  id: string; ref: string; title: string; status: "quoted" | "booked" | "in_progress" | "complete" | "cancelled"; statusLabel: string;
  lat: number; lng: number; customer: string; phone: string; address: string; when: string; crew: string[]; value?: string;
  orders: { id: string; label: string; tone: "good" | "warn" | "mute" }[]; nextDelivery?: string; weather?: { level: "ok" | "caution" | "stop"; text: string };
  flags: string[];
  low?: SiteStatus; // site running low on materials (with the ready-made order)
};

/** A new enquiry waiting for an answer: pinned by town (the exact address stays private until you take it on). */
export type LeadPin = {
  id: string; lat: number; lng: number; town: string; title: string; urgent: boolean; received: string; from: string;
  description: string; name?: string; phone?: string; address?: string; price?: string;
};
const LEAD_COLOR = "#7c3aed";
const COLOR: Record<JobPin["status"], string> = { in_progress: "#16a34a", booked: "#2563eb", quoted: "#64748b", complete: "#0f766e", cancelled: "#94a3b8" };
// "Running low" badge: bright yellow with red writing — fixed colours so it looks the same in light and dark mode
const LOW_STYLE = "background:#facc15;color:#b91c1c";
const LOW = { background: "#facc15", color: "#b91c1c" };

export function JobsMap({ jobs, leads = [], canApprove = false, showPrices = true, initial = null }: { jobs: JobPin[]; leads?: LeadPin[]; canApprove?: boolean; showPrices?: boolean; initial?: string | null }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markers = useRef<MlMarker[]>([]);
  const [sel, setSel] = useState<string | null>(initial);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      if (cancelled || !box.current) return;
      const map = new ml.Map({
        container: box.current,
        style: { version: 8, sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap contributors" } }, layers: [{ id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.3 } }] },
        center: [-3.8, 55.05], zoom: 8, attributionControl: { compact: true },
      });
      map.addControl(new ml.NavigationControl(), "top-right");
      map.on("load", () => { mapRef.current = map; setReady(true); });
    })();
    return () => { cancelled = true; markers.current.forEach((m) => m.remove()); markers.current = []; mapRef.current?.remove(); mapRef.current = null; };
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

  // Pins with names
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      markers.current.forEach((m) => m.remove());
      markers.current = jobs.map((j) => {
        const el = document.createElement("button");
        el.type = "button";
        el.setAttribute("aria-label", `${j.ref} ${j.title} — ${j.statusLabel}${j.low ? ` — running low on ${j.low.shortLines.length} materials` : ""}`);
        // Fixed colours (not theme classes) so the badge stays black-on-bright / red-on-white in dark mode too
        const low = j.low ? `<span class="ml-1 rounded-full px-1.5 py-px text-[11px] font-extrabold uppercase" style="${LOW_STYLE}">⚠ Running low</span>` : "";
        el.innerHTML = `<div class="flex max-w-[15rem] items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-bold text-white shadow-lg ring-2 ${j.low ? "ring-yellow-400" : "ring-white"}" style="background:${COLOR[j.status]}">⌂ ${j.ref}<span class="min-w-0 truncate ${j.low ? "hidden sm:inline" : ""}"> · ${j.title}</span>${low}</div>`;
        if (j.low) el.style.zIndex = "4";
        el.onclick = (e) => { e.stopPropagation(); setSel(j.id); };
        return new ml.Marker({ element: el }).setLngLat([j.lng, j.lat]).addTo(map);
      });
      for (const l of leads) {
        const el = document.createElement("button");
        el.type = "button";
        el.setAttribute("aria-label", `New ${l.urgent ? "urgent " : ""}lead in ${l.town}: ${l.title}`);
        el.innerHTML = `<div class="flex max-w-[13rem] items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-bold text-white shadow-lg ring-2 ${l.urgent ? "ring-red-500" : "ring-white"}" style="background:${LEAD_COLOR}">✦ Lead<span class="min-w-0 truncate"> · ${l.town}</span></div>`;
        el.onclick = (e) => { e.stopPropagation(); setSel(`lead:${l.id}`); };
        markers.current.push(new ml.Marker({ element: el }).setLngLat([l.lng, l.lat]).addTo(map));
      }
      const pts = [...jobs, ...leads];
      if (pts.length) {
        const lng = pts.map((j) => j.lng), lat = pts.map((j) => j.lat);
        map.fitBounds([[Math.min(...lng) - 0.04, Math.min(...lat) - 0.03], [Math.max(...lng) + 0.04, Math.max(...lat) + 0.03]], { padding: 50, maxZoom: 12, duration: 0 });
      }
    })();
  }, [jobs, leads, ready]);

  // Highlight + fly to the selected job
  useEffect(() => {
    const map = mapRef.current;
    const ids = [...jobs.map((x) => x.id), ...leads.map((x) => `lead:${x.id}`)];
    markers.current.forEach((m, i) => { m.getElement().style.zIndex = ids[i] === sel ? "6" : jobs[i]?.low ? "4" : i >= jobs.length ? "3" : ""; });
    const p = jobs.find((x) => x.id === sel) ?? leads.find((x) => `lead:${x.id}` === sel);
    if (map && p) map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 10), duration: 600 });
  }, [sel, jobs, leads]);

  const j = jobs.find((x) => x.id === sel);
  const lead = leads.find((x) => `lead:${x.id}` === sel);
  const tone = (t: string) => (t === "good" ? "text-good" : t === "warn" ? "text-warn" : "text-mute");

  return (
    <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="relative h-80 overflow-hidden rounded-xl border border-edge bg-slate-200 shadow-sm lg:h-[26rem]">
        <div className="absolute inset-0"><div ref={box} className="h-full w-full" /></div>
        <div className="absolute bottom-7 left-2 z-[3] flex flex-wrap gap-1.5 rounded-lg bg-white/90 px-2 py-1.5 text-[11px] shadow backdrop-blur">
          {(["in_progress", "booked", "quoted"] as const).map((s) => <span key={s} className="flex items-center gap-1"><span className="size-2.5 rounded-full" style={{ background: COLOR[s] }} />{s === "in_progress" ? "On site" : s === "booked" ? "Booked" : "Quoted"}</span>)}
          {leads.length > 0 && <span className="flex items-center gap-1"><span className="size-2.5 rounded-full" style={{ background: LEAD_COLOR }} />New lead ({leads.length})</span>}
          {jobs.some((x) => x.low) && <span className="flex items-center gap-1 rounded-full px-1.5 font-extrabold uppercase" style={LOW}>⚠ Running low ({jobs.filter((x) => x.low).length})</span>}
        </div>
      </div>
      <aside className="min-w-0 rounded-xl border border-edge bg-card p-4 text-sm shadow-sm">
        {lead ? (
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full px-2 py-0.5 text-xs font-semibold text-white" style={{ background: LEAD_COLOR }}>✦ New lead</span>
              {lead.urgent && <span className="rounded-full bg-bad-tint px-2 py-0.5 text-xs font-semibold text-bad">Urgent</span>}
              <button className="ml-auto min-h-9 px-2 text-mute" onClick={() => setSel(null)} aria-label="Close">✕</button>
            </div>
            <p className="mt-2 text-base font-semibold">{lead.title} · {lead.town}</p>
            <dl className="mt-2 grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1">
              <dt className="text-mute">Came in</dt><dd>{lead.received} · {lead.from}</dd>
              {lead.name && <><dt className="text-mute">Customer</dt><dd>{lead.name}{lead.phone && <a className="ml-1 text-brand" href={`tel:${lead.phone.replace(/\s/g, "")}`}>{lead.phone}</a>}</dd></>}
              {lead.address && <><dt className="text-mute">Address</dt><dd>{lead.address}</dd></>}
              {lead.price && <><dt className="text-mute">Price shown</dt><dd>{lead.price}</dd></>}
            </dl>
            {lead.description && <p className="mt-2 whitespace-pre-line text-mute">{lead.description}</p>}
            {!lead.address && <p className="mt-2 text-xs text-mute">The pin is the town. You&apos;ll see the address once you take the job on.</p>}
            <a href="/r/enquiries" className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand px-3 font-semibold text-white">Answer it in Enquiries →</a>
          </div>
        ) : j ? (
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-bold">{j.ref}</span><span className="font-medium">{j.title}</span>
              <span className="rounded-full px-2 py-0.5 text-xs font-semibold text-white" style={{ background: COLOR[j.status] }}>{j.statusLabel}</span>
              <button className="ml-auto min-h-9 px-2 text-mute" onClick={() => setSel(null)} aria-label="Close">✕</button>
            </div>
            <dl className="mt-2 grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1">
              <dt className="text-mute">Customer</dt><dd>{j.customer}{j.phone && <a className="ml-1 text-brand" href={`tel:${j.phone.replace(/\s/g, "")}`}>{j.phone}</a>}</dd>
              <dt className="text-mute">Site</dt><dd>{j.address} <a className="text-brand" target="_blank" rel="noopener" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${j.address}, Scotland`)}`}>Directions ↗</a></dd>
              <dt className="text-mute">When</dt><dd>{j.when}</dd>
              <dt className="text-mute">Crew</dt><dd>{j.crew.length ? j.crew.join(", ") : "Not assigned"}</dd>
              {j.value && <><dt className="text-mute">Value</dt><dd>{j.value}</dd></>}
              {j.weather && <><dt className="text-mute">Weather</dt><dd className={j.weather.level === "stop" ? "text-bad" : j.weather.level === "caution" ? "text-warn" : "text-good"}>{j.weather.text}</dd></>}
              {j.nextDelivery && <><dt className="text-mute">Delivery</dt><dd>{j.nextDelivery}</dd></>}
            </dl>
            {j.orders.length > 0 && (
              <div className="mt-2"><div className="text-xs font-semibold uppercase tracking-wide text-mute">Materials</div>
                <ul className="mt-0.5 space-y-0.5">{j.orders.map((o) => <li key={o.id}><a className="text-brand underline" href={`/r/orders/${o.id}`}>{o.id}</a> <span className={tone(o.tone)}>{o.label}</span></li>)}</ul>
              </div>
            )}
            {j.flags.length > 0 && <ul className="mt-2 space-y-0.5 text-warn">{j.flags.map((f) => <li key={f}>⚠️ {f}</li>)}</ul>}
            {j.low && <div className="mt-3"><RestockPanel key={j.id} s={j.low} canApprove={canApprove} compact showPrices={showPrices} /></div>}
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {j.status !== "complete" && j.status !== "cancelled" && (
                <a href={`/r/orders/new?job=${j.id}`} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand px-3 font-semibold text-white">🚚 Deliver to this site</a>
              )}
              <a href={`/r/jobs/${j.id}`} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-edge px-3 font-semibold">Open job →</a>
            </div>
          </div>
        ) : (
          <div className="text-mute">
            <p className="font-semibold text-ink">Job site map</p>
            <p className="mt-1">Tap a pin to see the job: customer, site, dates, crew, weather, materials and deliveries.{leads.length ? " Purple pins are new enquiries waiting for your answer." : ""}</p>
            <ul className="mt-3 max-h-64 space-y-1 overflow-auto">
              {leads.map((x) => <li key={`lead:${x.id}`}><button onClick={() => setSel(`lead:${x.id}`)} className="flex min-h-9 w-full items-center gap-2 rounded px-1 text-left hover:bg-slate-50"><span className="size-2.5 shrink-0 rounded-full" style={{ background: LEAD_COLOR }} /><b className="shrink-0 whitespace-nowrap text-ink">Lead</b><span className="truncate">{x.title} · {x.town}</span>{x.urgent && <span className="ml-auto shrink-0 text-[11px] font-bold text-bad">Urgent</span>}</button></li>)}
              {jobs.map((x) => <li key={x.id}><button onClick={() => setSel(x.id)} className="flex min-h-9 w-full items-center gap-2 rounded px-1 text-left hover:bg-slate-50"><span className="size-2.5 shrink-0 rounded-full" style={{ background: COLOR[x.status] }} /><b className="shrink-0 whitespace-nowrap text-ink">{x.ref}</b><span className="truncate">{x.title} · {x.address}</span>{x.low && <span className="ml-auto shrink-0 whitespace-nowrap rounded-full px-1.5 text-[11px] font-extrabold uppercase" style={LOW}>⚠ Running low</span>}</button></li>)}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}
