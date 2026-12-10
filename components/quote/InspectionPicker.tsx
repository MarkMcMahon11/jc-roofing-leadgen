"use client";
// Customer: pick a free inspection slot (next 8 weekdays, fixed times) and book it straight into the roofer's diary.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { bookInspection } from "@/lib/biz/quotepage-actions";
import { londonTime, SLOTS } from "@/lib/quotepage";

const dayDate = (d: string) => new Date(`${d}T12:00:00Z`);
const fmt = (d: string, o: Intl.DateTimeFormatOptions) => dayDate(d).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });

export function InspectionPicker({ token, days, taken, onBooked }: { token: string; days: string[]; taken: string[]; onBooked?: (iso: string) => void }) {
  const router = useRouter();
  const [day, setDay] = useState(days[0] ?? "");
  const [time, setTime] = useState("");
  const [gone, setGone] = useState<string[]>(taken);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const iso = (d: string, t: string) => new Date(londonTime(d, t)).toISOString();

  const confirm = () => start(async () => {
    setErr("");
    const r = await bookInspection(token, day, time);
    if (!r.ok) {
      setErr(r.error);
      if (/taken/i.test(r.error)) setGone((g) => [...g, iso(day, time)]);
      setTime("");
      return;
    }
    if (onBooked) onBooked(r.id ?? iso(day, time));
    else router.refresh();
  });

  return (
    <div className="min-w-0 rounded-2xl border border-edge bg-card p-3">
      <div role="group" aria-label="Choose a day" className="-mx-1 mb-3 flex snap-x gap-1.5 overflow-x-auto px-1 pb-1">
        {days.map((d) => (
          <button key={d} type="button" aria-pressed={day === d} aria-label={fmt(d, { weekday: "long", day: "numeric", month: "long" })}
            onClick={() => { setDay(d); setTime(""); setErr(""); }}
            className={`min-h-11 w-[60px] flex-none snap-start rounded-xl border-[1.5px] py-1.5 text-center text-[0.8125rem] leading-tight ${day === d ? "border-brand bg-brand-tint" : "border-edge"}`}>
            {fmt(d, { weekday: "short" })}<br /><b className="text-[1.0625rem]">{dayDate(d).getUTCDate()}</b>
            <span className="block text-xs text-mute">{fmt(d, { month: "short" })}</span>
          </button>
        ))}
      </div>
      <div role="group" aria-label="Choose a time" className="grid grid-cols-3 gap-1.5">
        {SLOTS.map((t) => {
          const off = gone.includes(iso(day, t));
          return (
            <button key={t} type="button" aria-pressed={time === t} disabled={off} aria-label={off ? `${t}, already taken` : t} onClick={() => { setTime(t); setErr(""); }}
              className={`min-h-11 rounded-xl border-[1.5px] py-2 text-center text-[0.9375rem] font-semibold ${off ? "border-edge text-mute line-through opacity-60" : time === t ? "border-brand bg-brand text-white" : "border-edge hover:border-brand"}`}>
              {t}
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="mt-1.5 min-h-4 text-[0.8125rem] font-semibold text-bad">{err}</p>
      {time && (
        <button type="button" disabled={pending} onClick={confirm} className="mt-1 min-h-12 w-full rounded-xl bg-brand px-4 text-base font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
          {pending ? "Booking…" : `Book ${fmt(day, { weekday: "long", day: "numeric", month: "long" })} at ${time}`}
        </button>
      )}
      <p className="mt-2 text-xs text-mute">Free, no obligation. About 30 minutes on site.</p>
    </div>
  );
}
