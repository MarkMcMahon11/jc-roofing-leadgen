"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clockIn } from "@/lib/biz/clock-actions";
import { btnPrimary, input, label } from "@/components/ui";

type Opt = { id: string; label: string };

/** Location if the phone allows it within a few seconds — never blocks clocking in. */
function where(): Promise<{ lat: number; lng: number; accuracy?: number } | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    const done = setTimeout(() => resolve(null), 6000);
    navigator.geolocation.getCurrentPosition(
      (p) => { clearTimeout(done); resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }); },
      () => { clearTimeout(done); resolve(null); },
      { enableHighAccuracy: false, timeout: 5000, maximumAge: 120_000 },
    );
  });
}

export function ClockIn({ jobs, workers, crewByJob }: { jobs: Opt[]; workers: Opt[]; crewByJob: Record<string, string[]> }) {
  const [job, setJob] = useState(jobs[0]?.id ?? "");
  const [worker, setWorker] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const crew = new Set(crewByJob[job] ?? []);
  const sorted = [...workers].sort((a, b) => Number(crew.has(b.id)) - Number(crew.has(a.id)));

  return (
    <div className="space-y-3">
      <div>
        <label className={label} htmlFor="clock-job">Job</label>
        <select id="clock-job" className={input} value={job} onChange={(e) => setJob(e.target.value)}>
          {jobs.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}
        </select>
      </div>
      <div>
        <label className={label} htmlFor="clock-who">Who are you?</label>
        <select id="clock-who" className={input} value={worker} onChange={(e) => setWorker(e.target.value)}>
          <option value="">Choose your name…</option>
          {sorted.map((w) => <option key={w.id} value={w.id}>{w.label}{crew.has(w.id) ? " (on this job)" : ""}</option>)}
        </select>
      </div>
      <button type="button" className={`${btnPrimary} w-full`} disabled={pending || !job || !worker} onClick={() => {
        setErr(""); setMsg("");
        start(async () => {
          const pos = await where();
          const r = await clockIn(job, worker, pos);
          if (!r.ok) setErr(r.error);
          else {
            setMsg(`Clocked in${pos ? " (location saved)" : ""}.`);
            setWorker("");
            router.refresh();
          }
        });
      }}>{pending ? "Clocking in…" : "Clock in"}</button>
      <p className="text-xs text-mute">If your phone asks, allowing location records where you clocked in. It&apos;s optional.</p>
      {msg && <p role="status" className="text-sm text-good">{msg}</p>}
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
    </div>
  );
}
