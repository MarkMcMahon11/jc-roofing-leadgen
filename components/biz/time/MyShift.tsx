"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Clock, LogIn, LogOut } from "lucide-react";
import { clockMeIn, clockMeOut } from "@/lib/biz/clock-actions";
import { input, label } from "@/components/ui";

type Job = { id: string; label: string; mine: boolean };

/** Location if the phone allows it within a few seconds — never blocks clocking in or out. */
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

const span = (ms: number) => { const m = Math.max(0, Math.floor(ms / 60_000)); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`; };
const hm = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** The worker's own clock: one big tap to start the shift (today's job is picked for them when it's obvious), a live
 *  timer while they work, one tap to end the day. `compact` is the slim version for the dashboard. */
export function MyShift({ open, jobs, auto, todayBefore, compact = false }: {
  open?: { since: string; job: string };
  jobs: Job[];
  auto: string | null; // the job they'll be clocked on to with one tap, if it's obvious
  todayBefore: number; // hours already done today in earlier shifts
  compact?: boolean;
}) {
  const [job, setJob] = useState(auto ?? jobs.find((j) => j.mine)?.id ?? "");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [now, setNow] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  useEffect(() => {
    if (!open) return;
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, [open]);

  const run = (fn: () => ReturnType<typeof clockMeOut>, ok: string) => {
    setErr(""); setMsg("");
    start(async () => {
      const r = await fn();
      if (!r.ok) setErr(r.error);
      else { setMsg(ok); router.refresh(); }
    });
  };
  const elapsed = open && now ? now - Date.parse(open.since) : 0;
  const total = todayBefore + elapsed / 3_600_000;

  if (open) {
    return (
      <section className={`surface relative overflow-hidden ${compact ? "mb-5 p-4" : "p-5"}`} aria-live="polite">
        <span aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-good" />
        <div className="flex flex-wrap items-center gap-3">
          <span aria-hidden className="ring-icon size-11 shrink-0 text-good"><Clock size={20} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-good">On the clock · {open.job}</p>
            <p className="tabular text-2xl font-semibold tracking-tight">{now ? span(elapsed) : "…"}</p>
            <p className="text-xs text-mute">Since {hm(open.since)}{todayBefore > 0 ? ` · ${total.toFixed(1)} h today in total` : ""}</p>
          </div>
          <button type="button" disabled={pending} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-bad px-5 text-base font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50"
            onClick={() => { if (window.confirm("Clock out and end your shift?")) run(async () => clockMeOut(await where()), "Clocked out — shift saved."); }}>
            <LogOut size={18} aria-hidden />{pending ? "Clocking out…" : "Clock out"}
          </button>
        </div>
        {compact && <Link href="/r/hours" className="mt-2 inline-flex min-h-10 items-center text-sm font-semibold text-brand">My hours & pay →</Link>}
        {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
      </section>
    );
  }

  const autoLabel = auto ? jobs.find((j) => j.id === auto)?.label : undefined;
  return (
    <section className={`surface relative overflow-hidden ${compact ? "mb-5 p-4" : "p-5"}`}>
      <span aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-brand" />
      {jobs.length ? (
        <div className="space-y-3">
          {autoLabel ? (
            <p className="text-sm text-mute">Today you&apos;re on <b className="text-ink">{autoLabel}</b></p>
          ) : (
            <div>
              <label className={label} htmlFor="my-job">Which job are you on?</label>
              <select id="my-job" className={input} value={job} onChange={(e) => setJob(e.target.value)}>
                <option value="">Choose the job…</option>
                {jobs.map((j) => <option key={j.id} value={j.id}>{j.label}{j.mine ? " (you're on this)" : ""}</option>)}
              </select>
            </div>
          )}
          <button type="button" disabled={pending || (!auto && !job)}
            className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-good px-6 text-lg font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50"
            onClick={() => run(async () => clockMeIn(auto ? null : job, await where()), "Clocked in — your time is running.")}>
            <LogIn size={20} aria-hidden />{pending ? "Clocking in…" : "Clock in"}
          </button>
          <p className="text-xs text-mute">One tap starts your time{todayBefore > 0 ? ` (${todayBefore.toFixed(1)} h already today)` : ""}. If your phone asks, location records where you clocked in — optional.</p>
          {compact && <Link href="/r/hours" className="inline-flex min-h-10 items-center text-sm font-semibold text-brand">My hours & pay →</Link>}
        </div>
      ) : <p className="text-sm text-mute">No booked or on-site jobs to clock on to today. The office will put you on one.</p>}
      {msg && <p role="status" className="mt-2 text-sm text-good">{msg}</p>}
      {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
    </section>
  );
}
