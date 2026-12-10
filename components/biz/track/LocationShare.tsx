"use client";
import { useEffect, useRef, useState } from "react";
import { shareLocation } from "@/lib/actions";
import { btnGhost, btnPrimary } from "../../ui";

/** Driver: share the phone's GPS while out on deliveries (sent at most once a minute, only when it has moved). */
export function LocationShare() {
  const [on, setOn] = useState(false);
  const [msg, setMsg] = useState("");
  const last = useRef<{ lat: number; lng: number; at: number } | null>(null);
  useEffect(() => {
    if (!on) return;
    if (!("geolocation" in navigator)) return;
    const id = navigator.geolocation.watchPosition(async (p) => {
      const { latitude: lat, longitude: lng } = p.coords;
      const prev = last.current;
      const moved = !prev || Math.hypot(lat - prev.lat, (lng - prev.lng) * 0.57) > 0.001; // ~100 m
      if (prev && (!moved || Date.now() - prev.at < 60_000)) return;
      last.current = { lat, lng, at: Date.now() };
      const r = await shareLocation(lat, lng);
      setMsg(r.ok ? `Sharing — last sent ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} for ${r.id} order(s) on your van` : r.error);
    }, (e) => setMsg(e.code === 1 ? "Location permission was refused — allow it in your phone's settings." : "Couldn't get a GPS fix."), { enableHighAccuracy: true, maximumAge: 30_000, timeout: 20_000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [on]);
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-edge bg-card p-3 text-sm shadow-sm">
      <span className="min-w-0 flex-1">📍 <b>Driver location</b> — roofers see your van live on their tracker while you&apos;re out.</span>
      <button className={on ? btnGhost : btnPrimary} onClick={() => { if (!("geolocation" in navigator)) return setMsg("This phone can't share its location."); setOn(!on); setMsg(on ? "Stopped sharing." : "Starting…"); }}>{on ? "Stop sharing" : "Share my location"}</button>
      {msg && <span className="w-full text-xs text-mute">{msg}</span>}
    </div>
  );
}
