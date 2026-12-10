import type { Me } from "@/lib/auth";
import type { Job } from "@/lib/types";
import { canManage } from "@/lib/biz/common";
import { clock, dateOnly, when, ymd } from "@/lib/format";
import { addDays, fetchForecast, forecastTown, jobRisk, suggestMove, worstOf } from "@/lib/biz/weather";
import { moveJobForWeather } from "@/lib/biz/weather-actions";
import { Card } from "@/components/ui";
import { ActButton } from "@/components/ActButton";
import { DayRiskLine, RiskBadge } from "./DayWeather";

/** Weather for the job's working days, with a "move it" button when the forecast says stop. */
export async function JobWeather({ me, job }: { me: Me; job: Job }) {
  const today = ymd(clock());
  const last = addDays(today, 15);
  const moves = job.weatherMoves ?? [];
  const live = (job.status === "booked" || job.status === "in_progress") && !!job.startDate;
  const inRange = live && jobRisk(job, null).some((d) => d.date >= today && d.date <= last);
  if (!inRange && !moves.length) return null;

  const town = forecastTown(job.town, me.org.town);
  const forecast = inRange ? await fetchForecast(town) : null;
  const rows = inRange ? jobRisk(job, forecast).filter((d) => d.date >= today && d.date <= last) : [];
  const worst = worstOf(rows.map((r) => r.risk));
  const mgr = canManage(me.user.role);
  const suggestion = worst === "stop" && mgr ? suggestMove(job, forecast, today) : null;

  return (
    <Card title="Weather" action={rows.length && forecast ? <RiskBadge level={worst} /> : undefined}>
      {rows.length > 0 && (
        forecast ? (
          <>
            <p className="mb-2 text-xs text-mute">Forecast for {town}{town !== job.town ? ` (nearest we have to ${job.town || "the site"})` : ""}</p>
            <ul className="-mx-4 divide-y divide-edge">
              {rows.map((r) => (
                <li key={r.date} className="grid grid-cols-1 gap-1 px-4 py-2 sm:grid-cols-[7rem_1fr] sm:gap-3">
                  <div className="text-sm font-medium">{dateOnly(r.date)}</div>
                  <DayRiskLine day={r.day} risk={r.risk} />
                </li>
              ))}
            </ul>
            {worst === "stop" && job.status === "booked" && mgr && (
              <div className="mt-3 rounded-lg bg-bad-tint p-3 text-sm">
                {suggestion ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="min-w-0 flex-1 basis-48">The next spell that suits a {job.days}-day job starts <b>{dateOnly(suggestion)}</b>. Moving it texts the customer and the crew.</span>
                    <ActButton action={moveJobForWeather.bind(null, job.id, suggestion)} confirm={`Move ${job.ref} to start ${dateOnly(suggestion)}? The customer and crew get a text.`}>Move to {dateOnly(suggestion)}</ActButton>
                  </div>
                ) : <span>No long enough dry spell in the 16-day forecast yet — keep an eye on it.</span>}
              </div>
            )}
            {worst === "stop" && job.status === "in_progress" && <p className="mt-3 rounded-lg bg-bad-tint p-3 text-sm">Already on site: make the roof watertight before the bad day and check sheeting and scaffold ties.</p>}
          </>
        ) : <p className="text-sm text-mute">Forecast unavailable right now. Check again later.</p>
      )}
      {moves.length > 0 && (
        <div className={rows.length ? "mt-4 border-t border-edge pt-3" : ""}>
          <h3 className="mb-1 text-sm font-semibold">Moved for the weather</h3>
          <ul className="space-y-1 text-sm">
            {[...moves].reverse().map((m, i) => (
              <li key={i} className="min-w-0 break-words"><b>{dateOnly(m.from)} → {dateOnly(m.to)}</b> <span className="text-mute">· {m.reason} · {when(m.at)}</span></li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
