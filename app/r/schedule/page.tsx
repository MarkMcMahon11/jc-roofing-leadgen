import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { canManage, customerOf, JOB_STATUS_LABEL, workerName } from "@/lib/biz/common";
import { clock, dateOnly, dayLabel, ymd } from "@/lib/format";
import { addDays, fetchForecasts, forecastTown, isSunday, jobDays, jobRisk, scheduledJobs, suggestMove, worstOf, type DayRisk, type Forecast } from "@/lib/biz/weather";
import { moveJobForWeather } from "@/lib/biz/weather-actions";
import { Badge, Card, Empty } from "@/components/ui";
import { ActButton } from "@/components/ActButton";
import { DayRiskLine, DayWeather, RiskBadge } from "@/components/biz/weather/DayWeather";
import type { Job } from "@/lib/types";

export const metadata = { title: "Schedule" };

export default async function Schedule() {
  const { db, org, user } = await requireMe("roofer");
  const now = clock();
  const today = ymd(now);
  const end = addDays(today, 13);
  const weekEnd = addDays(today, 6);
  const mgr = canManage(user.role);
  const jobs = scheduledJobs(db, org.id, today, end).sort((a, b) => (a.startDate ?? "").localeCompare(b.startDate ?? ""));
  const townOf = (j: Job) => forecastTown(j.town, org.town);
  const forecasts = await fetchForecasts([org.town, ...jobs.map(townOf)].map((t) => forecastTown(t, org.town)));
  const fc = (j: Job): Forecast | null => forecasts.get(townOf(j)) ?? null;
  const home = forecasts.get(forecastTown(org.town)) ?? null;
  const anyForecast = [...forecasts.values()].some(Boolean);

  // Each job's days in the next 14 days. A job on site past its planned days still shows today.
  const risks = new Map(jobs.map((j) => [j.id, jobRisk(j, fc(j))]));
  const daysOf = (j: Job) => {
    const d = jobDays(j).filter((x) => x >= today && x <= end);
    return d.length ? d : j.status === "in_progress" ? [today] : [];
  };
  const riskOn = (j: Job, date: string): DayRisk | null => risks.get(j.id)?.find((r) => r.date === date)?.risk ?? null;

  const flagged = jobs
    .map((j) => ({ job: j, bad: (risks.get(j.id) ?? []).filter((r) => r.date >= today && r.date <= weekEnd && r.risk?.level === "stop") }))
    .filter((x) => x.bad.length);
  const watch = jobs.filter((j) => !flagged.some((f) => f.job.id === j.id) && worstOf((risks.get(j.id) ?? []).filter((r) => r.date >= today && r.date <= weekEnd).map((r) => r.risk)) === "caution");

  const dates = Array.from({ length: 14 }, (_, i) => addDays(today, i));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-2xl font-bold">Schedule</h1>
        <p className="text-sm text-mute">Next 14 days · booked and on-site jobs with the forecast{mgr ? "" : " (view only)"}</p>
      </div>

      {!anyForecast && <p className="rounded-lg bg-warn-tint p-3 text-sm text-warn">Forecast unavailable right now — the schedule is shown without weather. Check again later.</p>}

      {anyForecast && (
        <Card title={flagged.length ? `${flagged.length} job${flagged.length === 1 ? "" : "s"} at risk this week` : "No weather stops this week"} action={flagged.length ? <Badge tone="red">Action</Badge> : <Badge tone="green">All clear</Badge>}>
          {flagged.length ? (
            <ul className="-mx-4 divide-y divide-edge">
              {flagged.map(({ job, bad }) => {
                const to = mgr ? suggestMove(job, fc(job), today) : null;
                return (
                  <li key={job.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1 basis-56">
                      <Link href={`/r/jobs/${job.id}`} className="font-semibold text-brand">{job.ref} · {job.title}</Link>
                      <div className="text-sm text-mute">{customerOf(db, job)?.name} · {job.town} · starts {dateOnly(job.startDate!)}, {job.days} day{job.days === 1 ? "" : "s"}</div>
                      <ul className="mt-1 space-y-0.5 text-sm text-bad">
                        {bad.map((b) => <li key={b.date}><b>{dayLabel(b.date, now)}:</b> {b.risk!.reason}</li>)}
                      </ul>
                    </div>
                    {mgr && job.status === "booked" && (to
                      ? <ActButton action={moveJobForWeather.bind(null, job.id, to)} confirm={`Move ${job.ref} to start ${dateOnly(to)}? The customer and crew get a text.`}>Move to {dateOnly(to)}</ActButton>
                      : <span className="text-sm text-mute">No dry spell in the forecast yet</span>)}
                    {job.status === "in_progress" && <span className="text-sm text-mute">On site — make it watertight first</span>}
                  </li>
                );
              })}
            </ul>
          ) : <p className="text-sm text-mute">Nothing booked this week hits a weather stop.</p>}
          {watch.length > 0 && <p className="mt-3 text-sm text-warn">Keep an eye on: {watch.map((j) => j.ref).join(", ")} (rain or wind on the edge).</p>}
        </Card>
      )}

      <Card title="Day by day">
        <ol className="-mx-4 divide-y divide-edge">
          {dates.map((date) => {
            const onDay = isSunday(date) ? [] : jobs.filter((j) => daysOf(j).includes(date));
            const homeDay = home?.days.find((d) => d.date === date) ?? null;
            return (
              <li key={date} className={`px-4 py-3 ${isSunday(date) ? "bg-slate-50" : ""}`}>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <h2 className="font-semibold">{dayLabel(date, now)}{date === today || date === addDays(today, 1) ? <span className="font-normal text-mute"> · {dateOnly(date)}</span> : null}</h2>
                  {anyForecast && <span className="min-w-0 text-mute"><DayWeather day={homeDay} /> <span className="text-xs">({forecastTown(org.town)})</span></span>}
                </div>
                {isSunday(date) ? <p className="mt-1 text-sm text-mute">Sunday — no work planned</p> : onDay.length ? (
                  <ul className="mt-2 space-y-2">
                    {onDay.map((j) => {
                      const r = riskOn(j, date);
                      const f = fc(j)?.days.find((d) => d.date === date) ?? null;
                      const n = jobDays(j).indexOf(date) + 1;
                      return (
                        <li key={j.id} className={`min-w-0 rounded-lg border p-2.5 ${r?.level === "stop" ? "border-red-200 bg-bad-tint/40" : r?.level === "caution" ? "border-amber-300 bg-warn-tint/40" : "border-edge"}`}>
                          <div className="flex flex-wrap items-center gap-2">
                            <Link href={`/r/jobs/${j.id}`} className="font-medium text-brand">{j.ref} · {j.title}</Link>
                            <Badge tone={j.status === "in_progress" ? "amber" : "blue"}>{JOB_STATUS_LABEL[j.status]}</Badge>
                            {r && <RiskBadge level={r.level} />}
                          </div>
                          <div className="mt-0.5 truncate text-sm text-mute">{j.town} · {n > 0 ? `day ${n} of ${j.days}` : "still on site"}{j.crewIds.length ? ` · ${j.crewIds.map((w) => workerName(db, w)).join(", ")}` : " · no crew yet"}</div>
                          {anyForecast && (fc(j) ? <div className="mt-1"><DayRiskLine day={f} risk={r} /></div> : <p className="mt-1 text-xs text-mute">Forecast unavailable for {townOf(j)}</p>)}
                        </li>
                      );
                    })}
                  </ul>
                ) : <p className="mt-1 text-sm text-mute">Nothing booked</p>}
              </li>
            );
          })}
        </ol>
        {!jobs.length && <Empty>No booked jobs in the next 14 days.</Empty>}
      </Card>
    </div>
  );
}
