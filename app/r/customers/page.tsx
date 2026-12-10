import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { companyName, JOB_STATUS_LABEL, seesMoney } from "@/lib/biz/common";
import { clock, dateOnly, gbp, when, ymd } from "@/lib/format";
import { contactOf, customerRows, pastCustomers, STORM_REASON, STORM_REPEAT_DAYS } from "@/lib/biz/repeat";
import { setCustomerReminders } from "@/lib/biz/repeat-actions";
import { addDays, fetchForecasts, forecastTown, STORM_GUST } from "@/lib/biz/weather";
import { townCoords } from "@/lib/geo";
import { Badge, Card, Empty, Stat, btnGhost, input } from "@/components/ui";
import { ActButton } from "@/components/ActButton";
import { StormAlertForm } from "@/components/biz/repeat/StormAlertForm";

export const metadata = { title: "Customers" };
const PAGE = 60;

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string; f?: string }> }) {
  const { db, org, user } = await requireMe("roofer", ["owner", "office"]);
  const cash = seesMoney(user.role);
  const sp = await searchParams;
  const q = String(sp.q ?? "").trim().toLowerCase().slice(0, 60);
  const f = ["past", "off"].includes(String(sp.f)) ? String(sp.f) : "";
  const now = clock();
  const today = ymd(now);

  const rows = customerRows(db, org.id);
  const shown = rows.filter((r) =>
    (!q || [r.customer.name, r.customer.address, r.customer.town, r.customer.phone].some((s) => s?.toLowerCase().includes(q))) &&
    (f !== "past" || r.jobs.some((j) => j.status === "complete")) &&
    (f !== "off" || r.customer.remindersOff));
  const past = pastCustomers(db, org.id);
  const totalSpent = rows.reduce((s, r) => s + r.totalSpent, 0);
  const repeatCount = rows.filter((r) => r.jobs.filter((j) => j.status === "complete").length > 1).length;

  // Storm alert: who can we reach, by town.
  const recent = new Set(db.messages.filter((m) => m.orgId === org.id && m.reason === STORM_REASON && now - Date.parse(m.at) < STORM_REPEAT_DAYS * 86_400_000).map((m) => m.ref));
  const byTown = new Map<string, number>();
  for (const c of past) byTown.set(c.town || org.town, (byTown.get(c.town || org.town) ?? 0) + (!c.remindersOff && contactOf(c) && !recent.has(c.id) ? 1 : 0));
  const towns = [...byTown.entries()].map(([town, reachable]) => ({ town, reachable })).sort((a, b) => b.reachable - a.reachable || a.town.localeCompare(b.town));

  // Live: any of our area towns forecast gusts ≥ 50 mph in the next 7 days?
  const area = [...new Set([org.town, ...towns.map((t) => t.town)].filter((t) => townCoords(t)))].slice(0, 6);
  const fc = await fetchForecasts(area.map((t) => forecastTown(t, org.town)));
  const week = addDays(today, 6);
  const storms = area.flatMap((t) => {
    const days = (fc.get(forecastTown(t, org.town))?.days ?? []).filter((d) => d.date >= today && d.date <= week && d.gustMph >= STORM_GUST);
    if (!days.length) return [];
    const worst = days.reduce((a, b) => (b.gustMph > a.gustMph ? b : a));
    return [{ town: t, gust: Math.round(worst.gustMph), date: worst.date }];
  }).sort((a, b) => b.gust - a.gust);
  const storm = storms[0];
  const defaultBody = storm
    ? `gusts up to ${storm.gust} mph are forecast ${dateOnly(storm.date)}. Want us to check your roof afterwards? Reply YES and we'll book you in.`
    : "strong winds are forecast this week. Want us to check your roof afterwards? Reply YES and we'll book you in.";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-2xl font-bold">Customers</h1>
        <p className="text-sm text-mute">Job history, reviews, yearly reminders and storm alerts</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Customers" value={rows.length} />
        <Stat label="Past customers" value={past.length} sub="had a job finished" />
        <Stat label="Repeat customers" value={repeatCount} sub="more than one job" tone={repeatCount ? "good" : undefined} />
        {cash ? <Stat label="Work done" value={gbp(totalSpent)} sub="completed jobs, ex VAT" /> : <Stat label="Jobs finished" value={past.length} sub="customers with work done" />}
      </div>

      {storm && (
        <div role="status" className="rounded-xl border border-amber-300 bg-warn-tint p-4 text-sm">
          <b className="text-warn">Storm coming:</b> gusts up to <b>{storm.gust} mph</b> forecast in {storms.map((s) => s.town).join(", ")} ({dateOnly(storm.date)}). A storm alert to past customers there usually brings in inspection and repair work.{" "}
          <a href="#storm" className="font-semibold text-brand underline">Send a storm alert</a>
        </div>
      )}

      <Card title={<span id="storm">Storm warning to past customers</span>}>
        {past.length ? (
          <StormAlertForm towns={towns} defaultTowns={storm ? storms.map((s) => s.town).filter((t) => byTown.has(t)) : []} defaultBody={defaultBody} company={companyName(org)} />
        ) : <Empty>No past customers yet — storm alerts go to customers whose job is complete.</Empty>}
      </Card>

      <Card title={`Customers (${shown.length})`}>
        <form className="mb-3 flex flex-wrap gap-2" action="/r/customers">
          <input name="q" defaultValue={q} placeholder="Search name, address, town, phone" aria-label="Search customers" className={`${input} min-w-0 flex-1 basis-48`} />
          {f && <input type="hidden" name="f" value={f} />}
          <button className={btnGhost}>Search</button>
        </form>
        <div className="mb-3 flex flex-wrap gap-2 text-sm">
          {[["", "All"], ["past", "Past customers"], ["off", "Reminders off"]].map(([k, l]) => (
            <Link key={k} href={`/r/customers?${new URLSearchParams({ ...(q ? { q } : {}), ...(k ? { f: k } : {}) })}`} className={`inline-flex min-h-10 items-center rounded-full px-3 font-medium ring-1 ${f === k ? "bg-ink text-white ring-ink" : "bg-white ring-edge"}`}>{l}</Link>
          ))}
        </div>
        {shown.length ? (
          <ul className="-mx-4 divide-y divide-edge">
            {shown.slice(0, PAGE).map(({ customer: c, jobs, lastJob, totalSpent: spent, reviewRequestedAt }) => (
              <li key={c.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-56">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="break-words">{c.name}</b>
                    {c.remindersOff && <Badge tone="gray">Reminders off</Badge>}
                    {reviewRequestedAt ? <Badge tone="teal">Review asked {when(reviewRequestedAt).split(",")[0]}</Badge> : jobs.some((j) => j.status === "complete") ? <Badge tone="amber">No review asked</Badge> : null}
                  </div>
                  <div className="break-words text-sm text-mute">{c.address}{c.phone ? ` · ${c.phone}` : ""}</div>
                  {lastJob && (
                    <div className="mt-1 text-sm">
                      Last job: <Link href={`/r/jobs/${lastJob.id}`} className="text-brand">{lastJob.ref} {lastJob.title}</Link>{" "}
                      <span className="text-mute">· {JOB_STATUS_LABEL[lastJob.status]}{lastJob.completedAt ? ` ${dateOnly(ymd(Date.parse(lastJob.completedAt)))}` : lastJob.startDate ? ` ${dateOnly(lastJob.startDate)}` : ""}</span>
                      {jobs.length > 1 && <span className="text-mute"> · {jobs.length} jobs in all</span>}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                  {cash && <><div className="tabular font-semibold">{gbp(spent)}</div>
                  <div className="text-xs text-mute">spent (completed)</div></>}
                  <ActButton action={setCustomerReminders.bind(null, c.id, !c.remindersOff)} className={`${btnGhost} text-xs`}>
                    {c.remindersOff ? "Turn reminders on" : "Turn reminders off"}
                  </ActButton>
                </div>
              </li>
            ))}
          </ul>
        ) : <Empty>{q || f ? "No customers match." : "No customers yet."}</Empty>}
        {shown.length > PAGE && <p className="mt-3 text-sm text-mute">Showing the {PAGE} most recent of {shown.length}. Search to find others.</p>}
      </Card>
    </div>
  );
}
