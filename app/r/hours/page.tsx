import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, Clock, Download, PoundSterling, TrendingUp } from "lucide-react";
import { requireMe } from "@/lib/auth";
import { canManage, seesMoney } from "@/lib/biz/common";
import { myHours, myShiftProps, shiftPay } from "@/lib/biz/hours";
import { shiftHours, ukHm } from "@/lib/biz/clock";
import { clock, dateOnly, gbp, ymd } from "@/lib/format";
import { Badge, Card, Empty, Stat, btnGhost } from "@/components/ui";
import { MyShift } from "@/components/biz/time/MyShift";
import { AskFix } from "@/components/biz/time/AskFix";
import { FixShift } from "@/components/biz/time/FixShift";
import { ActButton } from "@/components/ActButton";
import { approveAsk } from "@/lib/biz/clock-actions";
import { btnPrimary } from "@/components/ui";

const hrs = (h: number) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`; };
const monthName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
const short = (d: string) => dateOnly(d).split(" ").slice(0, 3).join(" ");

export default async function MyHoursPage({ searchParams }: { searchParams: Promise<{ w?: string | string[] }> }) {
  const { db, org, user } = await requireMe("roofer");
  const now = clock();
  const today = ymd(now);
  const wq = (await searchParams).w;
  // The owner / office can open any worker's page (same view the worker sees); everyone else only their own.
  if (user.role === "owner" && typeof wq !== "string") redirect("/r/timesheets"); // the owner opens a worker's page from Hours & pay
  const other = typeof wq === "string" && canManage(user.role) && wq !== user.workerId ? db.workers.find((w) => w.id === wq && w.rooferId === org.id) : undefined;
  const workerId = other?.id ?? user.workerId;
  const h = workerId ? myHours(db, org.id, workerId, now) : null;

  if (!h) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className="text-2xl font-bold">My hours & pay</h1>
        <Card><Empty>Your account isn&apos;t linked to a crew record, so there are no hours to show.{canManage(user.role) ? " Open a worker's hours from Timesheets." : " Ask the office to link it."}</Empty></Card>
        {canManage(user.role) && <Link href="/r/timesheets" className={btnGhost}>Timesheets →</Link>}
      </div>
    );
  }

  const self = !other;
  const pay = self || seesMoney(user.role); // your own pay, or the owner looking; never the office looking at someone else's
  const before = h.worker.kind === "subcontractor" ? "before CIS" : "before tax & NI";
  const jobRef = (id: string) => db.jobs.find((j) => j.id === id)?.ref ?? "Job";
  const who = (id: string) => db.users.find((u) => u.id === id)?.name ?? "the office";
  const maxDay = Math.max(8, ...h.week.perDay.map((d) => d.hours));
  const weeks = new Map<string, typeof h.recent>();
  for (const t of h.recent) { const k = t.date >= h.week.from ? "This week" : `Week of ${short(new Date(Date.parse(`${t.date}T12:00:00Z`) - ((new Date(`${t.date}T12:00:00Z`).getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10))}`; weeks.set(k, [...(weeks.get(k) ?? []), t]); }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">{self ? "My hours & pay" : `${h.worker.name}: hours${pay ? " & pay" : ""}`}</h1>
          <p className="text-sm text-mute">{self ? `${h.worker.name} · ` : ""}{h.worker.trade} · {h.worker.kind === "subcontractor" ? "subcontractor" : "employee"}{h.usualStart ? ` · usually starts ${h.usualStart}` : ""}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(self || user.role === "owner") && <a href={`/r/hours/csv${self ? "" : `?w=${h.worker.id}`}`} className={btnGhost}><Download size={16} aria-hidden />Download</a>}
          {canManage(user.role) && <Link href="/r/timesheets" className={btnGhost}>Timesheets</Link>}
        </div>
      </div>

      {self && <MyShift {...myShiftProps(db, org.id, h.worker.id, now)} />}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat i={0} icon={<Clock size={14} />} label="Today" value={hrs(h.today.hours)} sub={pay ? `${gbp(h.today.pay)} ${before}` : `${h.today.shifts} shift${h.today.shifts === 1 ? "" : "s"}`} />
        <Stat i={1} icon={<CalendarDays size={14} />} label="This week" value={hrs(h.week.hours)} sub={`${pay ? `${gbp(h.week.pay)} · ` : ""}${h.week.days} day${h.week.days === 1 ? "" : "s"}`} />
        <Stat i={2} icon={<TrendingUp size={14} />} label={`This month (${monthName(h.month.from)})`} value={pay ? gbp(h.month.pay) : hrs(h.month.hours)} sub={`${hrs(h.month.hours)} · ${h.month.days} days`} />
        <Stat i={3} icon={<PoundSterling size={14} />} label="Tax year so far" value={pay ? gbp(h.taxYear.pay) : hrs(h.taxYear.hours)} sub={`since 6 Apr · ${h.taxYear.days} days`} />
      </div>

      <Card title="This week, day by day" action={<span className="text-sm text-mute">Last week {hrs(h.lastWeek.hours)} · usual {hrs(h.avgWeek)}</span>}>
        <ul className="grid grid-cols-7 items-end gap-1.5 sm:gap-3" aria-label="Hours per day this week">
          {h.week.perDay.map((d) => (
            <li key={d.date} className="flex flex-col items-center gap-1">
              <span className="tabular text-xs font-semibold">{d.hours ? d.hours.toFixed(1) : "–"}</span>
              <span className="flex h-24 w-full items-end overflow-hidden rounded-lg bg-slate-100/70"><span className={`w-full rounded-lg ${d.date === today ? "bg-good" : "bg-brand/80"}`} style={{ height: `${(d.hours / maxDay) * 100}%` }} /></span>
              <span className={`text-[11px] ${d.date === today ? "font-semibold text-ink" : "text-mute"}`}>{dateOnly(d.date).slice(0, 3)}</span>
            </li>
          ))}
        </ul>
        {pay && <p className="mt-3 text-xs text-mute">Pay is worked out as hours ÷ 8 × {self ? "your" : "the"} day rate of {gbp(h.worker.dayRate)}, {before}. {self ? "Your payslip from the office is the final figure." : ""}</p>}
      </Card>

      {pay && h.cis && (
        <Card title="CIS this tax year">
          <p className="text-sm">Gross {gbp(h.taxYear.pay)} · <b>{gbp(h.cis.deductedYear)}</b> held back for HMRC ({h.cis.rate * 100}%) · net {gbp(h.cis.netYear)}</p>
          <p className="mt-1 text-xs text-mute">Deductions count towards {self ? "your" : "their"} tax bill — keep the monthly CIS statements for {self ? "your" : "their"} self-assessment.</p>
        </Card>
      )}

      {h.forgotten.length > 0 && (
        <Card title={`Forgot to clock out (${h.forgotten.length})`}>
          <p className="mb-3 text-sm text-mute">These count as 0 hours until they&apos;re sorted. {self ? "Say when you finished and the office approves it." : "Fix the time below."}</p>
          <ul className="divide-y divide-edge">
            {h.forgotten.map((t) => (
              <li key={t.id} className="space-y-1.5 py-3">
                <p className="text-sm"><b>{dateOnly(t.date)}</b> · {jobRef(t.jobId)} · in at {ukHm(t.clockIn)} {t.ask && <Badge tone="amber">{self ? "you said" : "says"} {ukHm(t.ask.out)} — waiting for approval</Badge>}</p>
                {self ? <AskFix id={t.id} sent={t.ask ? ukHm(t.ask.out) : undefined} /> : (
                  <>
                    {t.ask && <div className="flex flex-wrap items-center gap-2"><ActButton action={approveAsk.bind(null, t.id)} className={btnPrimary}>Approve {ukHm(t.ask.out)}</ActButton>{t.ask.note && <span className="text-sm text-mute">“{t.ask.note}”</span>}<span className="text-xs text-mute">or change it:</span></div>}
                    <FixShift id={t.id} inHm={ukHm(t.clockIn)} outHm={t.ask ? ukHm(t.ask.out) : ""} />
                  </>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Every shift (last 6 weeks)">
        {h.recent.length ? (
          <div className="space-y-4">
            {[...weeks].map(([wk, ts]) => (
              <div key={wk}>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-mute">{wk} · {hrs(ts.reduce((s, t) => s + shiftHours(t, now), 0))}</p>
                <ul className="-mx-4 divide-y divide-edge">
                  {ts.map((t) => {
                    const sh = shiftHours(t, now);
                    return (
                      <li key={t.id} className="px-4 py-2 text-sm">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <b>{short(t.date)}</b>
                          <span className="text-mute">{jobRef(t.jobId)}</span>
                          <span className="tabular">{ukHm(t.clockIn)}–{t.clockOut ? ukHm(t.clockOut) : t.date === today ? "now" : "?"}</span>
                          {t.where && <span title="Location saved at clock-in" className="text-mute">📍</span>}
                          <span className="ml-auto tabular font-semibold">{hrs(sh)}{pay && sh > 0 ? <span className="ml-2 font-normal text-mute">{gbp(shiftPay(db, t, now))}</span> : null}</span>
                        </div>
                        {(t.changes ?? []).map((c, i) => <p key={i} className="mt-0.5 text-xs text-warn">✎ {c.what} · {new Date(c.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" })}{c.by && !c.what.includes(who(c.by)) ? ` · ${who(c.by)}` : ""}</p>)}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        ) : <Empty>No shifts in the last 6 weeks.</Empty>}
        <p className="mt-3 text-xs text-mute">Every change the office makes to {self ? "your" : "these"} hours is shown here with who did it and when{self ? ", and you get a notice" : ""}.</p>
      </Card>
    </div>
  );
}
