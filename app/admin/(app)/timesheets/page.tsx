"use client";

import { Jump, jumpHref } from "@/components/admin/Jump";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Clock, Download, LogIn, LogOut, Plus } from "lucide-react";
import { Badge, Button, Card, CardHeader, Empty, Field, FormError, Input, Modal, PageHeader, Select, Stat, Table, Td, Th } from "@/components/admin/ui";
import { addDays, fmtDay, gbp } from "@/lib/ops/format";
import { anchorOf } from "@/lib/ops/selectors";
import { approveAsk, clockIn, clockOut, deleteShift, saveShift } from "@/lib/ops/clock";
import { dayOf, hoursCsv, hoursWatch, jobsToClock, mondayOf, shiftHours, shiftPay, ukHm, ukTimeToIso, weekGrid, type HoursFinding } from "@/lib/ops/hours";
import { useOps } from "@/lib/ops/store";
import type { FleetDB, Timesheet } from "@/lib/ops/types";

const hrs = (n: number) => (n ? `${n.toLocaleString("en-GB", { maximumFractionDigits: 1 })} h` : "—");
const nowHm = (now: number) => ukHm(new Date(now).toISOString());
const jobLabel = (db: FleetDB, id?: string) => {
  const j = db.jobs.find((x) => x.id === id);
  return j ? `${j.title}${j.customer ? `, ${j.customer}` : ""}` : "No job";
};

type Dialog =
  | { kind: "in"; crewId?: string }
  | { kind: "out"; crewId: string }
  | { kind: "shift"; ts?: Timesheet; crewId?: string; outHm?: string }
  | null;

export default function TimesheetsPage() {
  const { db, mutate } = useOps();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const today = dayOf(now);
  const [monday, setMonday] = useState(() => mondayOf(today));
  const [who, setWho] = useState("");
  const [jobF, setJobF] = useState(""); // only the shifts clocked on one job (from the job's "See the shifts" link)
  const [shown, setShown] = useState(40); // the list grows with "Show more" (no scroll box inside the page)
  const [from, setFrom] = useState(() => addDays(today, -27));
  const [dialog, setDialog] = useState<Dialog>(null);
  const [notice, setNotice] = useState("");

  const findings = useMemo(() => hoursWatch(db, now), [db, now]);
  const onClock = db.timesheets.filter((t) => !t.clockOut && t.date === today).sort((a, b) => a.clockIn.localeCompare(b.clockIn));
  const grid = useMemo(() => weekGrid(db, monday, now), [db, monday, now]);
  const thisWeek = useMemo(() => weekGrid(db, mondayOf(today), now), [db, today, now]);
  const shifts = db.timesheets
    .filter((t) => t.date >= from && (!who || t.crewId === who) && (!jobF || t.jobId === jobF))
    .sort((a, b) => b.clockIn.localeCompare(a.clockIn));
  const name = (id: string) => db.crew.find((c) => c.id === id)?.name ?? "Someone";

  function run(fn: (d: FleetDB) => unknown, done?: string) {
    try {
      mutate((d) => fn(d));
      setNotice(done ?? "");
      return true;
    } catch (e) {
      setNotice((e as Error).message);
      return false;
    }
  }

  function download() {
    const csv = hoursCsv(db, monday, addDays(monday, 6), now, who || undefined);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `hours ${monday}${who ? ` ${name(who)}` : ""}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function findingButtons(f: HoursFinding) {
    const ts = f.tsId ? db.timesheets.find((t) => t.id === f.tsId) : undefined;
    if (f.key.startsWith("ask|") && ts?.ask)
      return (
        <>
          <Button size="sm" onClick={() => run((d) => approveAsk(d, { tsId: ts.id, now: Date.now() }), `Approved: ${name(ts.crewId)} finished at ${ukHm(ts.ask!.out)}.`)}>Approve {ukHm(ts.ask.out)}</Button>
          <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: "shift", ts })}>Change it</Button>
        </>
      );
    if ((f.key.startsWith("forgot|") || f.key.startsWith("long|") || f.key.startsWith("rest|") || f.key.startsWith("offjob|")) && ts)
      return <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: "shift", ts })}>{f.key.startsWith("forgot|") ? "Put in the finish time" : "Check the times"}</Button>;
    if (f.key.startsWith("late|") && ts) return <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: "out", crewId: ts.crewId })}><LogOut size={14} /> Clock them out</Button>;
    if (f.key.startsWith("noshow|"))
      return (
        <>
          <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: "in", crewId: f.crewId })}><LogIn size={14} /> Clock them in</Button>
          {db.crew.find((c) => c.id === f.crewId)?.phone && <a href={`tel:${db.crew.find((c) => c.id === f.crewId)!.phone.replace(/\s/g, "")}`} className="inline-flex min-h-10 items-center rounded-xl px-3 text-sm font-semibold text-brand hover:bg-silver-soft">Ring</a>}
        </>
      );
    return <Link href={`/admin/crew/${f.crewId}`} className="inline-flex min-h-10 items-center rounded-xl px-3 text-sm font-semibold text-brand hover:bg-silver-soft">Open their page</Link>;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hours and pay"
        sub="Clock-ins from WhatsApp and the office. Pay is hours ÷ 8 × their day rate, before tax, NI and CIS."
        actions={
          <>
            <Button variant="secondary" onClick={() => setDialog({ kind: "shift" })}><Plus size={16} /> Add a shift</Button>
            <Button onClick={() => setDialog({ kind: "in" })}><LogIn size={16} /> Clock someone in</Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
        <Stat href={jumpHref("/admin/timesheets", "now", "now")} label="On the clock now" value={onClock.length} sub={onClock.length ? onClock.map((t) => name(t.crewId).split(" ")[0]).join(", ") : "Nobody"} />
        <Stat href={jumpHref("/admin/timesheets", "week", "week")} label="Hours this week" value={hrs(thisWeek.hours)} sub={`${thisWeek.rows.filter((r) => r.hours > 0).length} people`} />
        <Stat href={jumpHref("/admin/timesheets", "week", "week")} label="Pay this week" value={gbp(Math.round(thisWeek.pay))} sub="Before tax, NI and CIS" />
        <Stat href={jumpHref("/admin/timesheets", "checks", "checks")} label="To check" value={findings.filter((f) => f.level !== "info").length} tone={findings.some((f) => f.level !== "info") ? "bad" : "good"} sub={findings.length ? `${findings.length} in total` : "All in order"} />
      </div>

      <Jump
        onShow={(s) => {
          if (s === "week") setMonday(mondayOf(today));
          if (s.startsWith("job:")) {
            const id = s.slice(4);
            const first = db.timesheets.filter((t) => t.jobId === id).reduce((m, t) => (t.date < m ? t.date : m), today);
            setJobF(id);
            setWho("");
            setFrom(first);
          }
          if (s.startsWith("crew:")) {
            const [, id, f] = s.split(":");
            setWho(id ?? "");
            if (f && /^\d{4}-\d{2}-\d{2}$/.test(f)) {
              setFrom(f);
              setMonday(mondayOf(f));
            }
          }
        }}
      />

      {notice && (
        <p role="status" className="rounded-xl border border-edge bg-surface px-4 py-2.5 text-sm">
          {notice} <button type="button" onClick={() => setNotice("")} className="ml-2 text-steel underline">Hide</button>
        </p>
      )}

      <div className="grid gap-4 @5xl:grid-cols-2">
        <Card id="now">
          <CardHeader title="On the clock now" sub={onClock.length ? `${onClock.length} clocked in` : "Nobody is clocked in"} />
          <ul className="divide-y divide-silver">
            {onClock.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <div className="min-w-0">
                  <Link href={`/admin/crew/${t.crewId}`} className="font-semibold hover:underline">{name(t.crewId)}</Link>
                  <div className="text-xs text-steel">Since {ukHm(t.clockIn)} · {hrs(Math.round(shiftHours(t, now) * 10) / 10)} · {jobLabel(db, t.jobId)}</div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: "out", crewId: t.crewId })}><LogOut size={14} /> Clock out</Button>
              </li>
            ))}
            {onClock.length === 0 && <Empty>The crew clock in by texting &quot;in&quot; to the company WhatsApp, or you can clock them in here.</Empty>}
          </ul>
        </Card>

        <Card id="checks">
          <CardHeader title="Hours checks" sub={findings.length ? `${findings.length} to look at` : "Nothing to fix"} />
          <ul className="divide-y divide-silver">
            {findings.map((f) => (
              <li key={f.key} id={anchorOf(f.key)} className="scroll-mt-24 space-y-2 px-5 py-3 text-sm">
                <div className="flex items-start gap-2">
                  <span aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${f.level === "action" ? "bg-danger" : f.level === "warning" ? "bg-amber-500" : "bg-sky-500"}`} />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{f.text}</div>
                    <div className="mt-0.5 text-xs text-steel"><b>Why:</b> {f.why} <b>Fix:</b> {f.fix}</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pl-4">{findingButtons(f)}</div>
              </li>
            ))}
            {findings.length === 0 && <Empty>No forgotten clock-outs, long shifts or rest breaks to check.</Empty>}
          </ul>
        </Card>
      </div>

      <Card id="week">
        <CardHeader
          title={`Week of ${fmtDay(monday)}`}
          sub={`${hrs(grid.hours)} · ${gbp(grid.pay)} before deductions`}
          action={
            <div className="flex items-center gap-1">
              <Button size="sm" variant="ghost" aria-label="Previous week" onClick={() => setMonday(addDays(monday, -7))}><ChevronLeft size={16} /></Button>
              {monday !== mondayOf(today) && <Button size="sm" variant="ghost" onClick={() => setMonday(mondayOf(today))}>This week</Button>}
              <Button size="sm" variant="ghost" aria-label="Next week" disabled={monday >= mondayOf(today)} onClick={() => setMonday(addDays(monday, 7))}><ChevronRight size={16} /></Button>
              <Button size="sm" variant="secondary" onClick={download}><Download size={14} /> Spreadsheet</Button>
            </div>
          }
        />
        {/* totals first and the name pinned, so on a phone the important figures show before you scroll sideways to the days */}
        <Table minWidth={700}>
          <thead>
            <tr>
              <Th className="sticky left-0 z-10">Name</Th>
              <Th right>Hours</Th>
              <Th right>Pay</Th>
              <Th right>CIS held</Th>
              {grid.days.map((d) => <Th key={d} right>{new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })}</Th>)}
            </tr>
          </thead>
          <tbody>
            {grid.rows.map((r) => (
              <tr key={r.crew.id} className="hover:bg-silver-soft">
                <Td className="sticky left-0 z-10 bg-surface">
                  <button type="button" className="inline-flex min-h-10 items-center text-left font-medium hover:underline" onClick={() => { setWho(r.crew.id); setFrom(monday); document.getElementById("list")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>{r.crew.name}</button>
                  {r.noRate && <div className="text-xs text-amber-700">No day rate</div>}
                </Td>
                <Td right className="font-semibold">{hrs(r.hours)}</Td>
                <Td right>{gbp(r.pay)}</Td>
                <Td right>{r.cisHeld ? gbp(r.cisHeld) : "—"}</Td>
                {r.perDay.map((h, i) => <Td key={i} right className={grid.days[i] === today ? "bg-brand/5" : ""}>{h ? h.toFixed(1) : <span className="text-ctrl">·</span>}</Td>)}
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <Card id="list">
        <CardHeader title="Shifts" sub={`${shifts.length} since ${fmtDay(from)}${who ? ` · ${name(who)}` : ""}`} />
        {jobF && (
          <p className="mx-5 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-edge bg-silver-soft px-3 py-2 text-sm">
            Only shifts on <b>{jobLabel(db, jobF)}</b>
            <button type="button" onClick={() => setJobF("")} className="ml-auto inline-flex min-h-10 items-center text-brand underline-offset-2 hover:underline">Show all jobs</button>
          </p>
        )}
        <div className="grid gap-3 px-5 pb-3 sm:grid-cols-2">
          <Field label="Person">
            <Select value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Everyone</option>
              {db.crew.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="From"><Input type="date" value={from} max={today} onChange={(e) => e.target.value && setFrom(e.target.value)} /></Field>
        </div>
        <ul className="divide-y divide-silver border-t border-silver">
          {shifts.slice(0, shown).map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => setDialog({ kind: "shift", ts: t })} className="flex w-full items-center justify-between gap-3 px-5 py-2.5 text-left text-sm hover:bg-silver-soft">
                <div className="min-w-0">
                  <div className="font-medium">{name(t.crewId)} <span className="font-normal text-steel">· {fmtDay(t.date)}</span></div>
                  <div className="truncate text-xs text-steel">{ukHm(t.clockIn)} to {t.clockOut ? ukHm(t.clockOut) : t.date === today ? "now" : "not clocked out"} · {jobLabel(db, t.jobId)}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-right">
                  {t.ask && <Badge tone="amber">To approve</Badge>}
                  {!t.clockOut && t.date < today && !t.ask && <Badge tone="red">No clock-out</Badge>}
                  {t.changes?.length ? <Badge>Edited</Badge> : null}
                  <div><div className="font-medium tabular-nums">{hrs(Math.round(shiftHours(t, now) * 100) / 100)}</div><div className="text-xs text-steel tabular-nums">{gbp(shiftPay(db, t, now))}</div></div>
                </div>
              </button>
            </li>
          ))}
          {shifts.length === 0 && <Empty>No shifts in this period.</Empty>}
        </ul>
        {shifts.length > shown && (
          <div className="border-t border-silver px-5 py-3 text-center">
            <Button variant="secondary" size="sm" onClick={() => setShown((n) => n + 40)}>Show more ({shifts.length - shown} older)</Button>
          </div>
        )}
      </Card>

      {dialog?.kind === "in" && <ClockInDialog db={db} crewId={dialog.crewId} onClose={() => setDialog(null)} run={run} />}
      {dialog?.kind === "out" && <ClockOutDialog db={db} crewId={dialog.crewId} onClose={() => setDialog(null)} run={run} />}
      {dialog?.kind === "shift" && <ShiftDialog db={db} ts={dialog.ts} onClose={() => setDialog(null)} run={run} />}
    </div>
  );
}

type Run = (fn: (d: FleetDB) => unknown, done?: string) => boolean;

function ClockInDialog({ db, crewId, onClose, run }: { db: FleetDB; crewId?: string; onClose: () => void; run: Run }) {
  const [now] = useState(() => Date.now());
  const today = dayOf(now);
  const free = db.crew.filter((c) => c.status === "active" && !db.timesheets.some((t) => t.crewId === c.id && !t.clockOut && t.date === today));
  const [who, setWho] = useState(crewId ?? free[0]?.id ?? "");
  const jobs = jobsToClock(db, who, now);
  const [job, setJob] = useState(() => jobs.find((j) => j.mine)?.id ?? "");
  const [hm, setHm] = useState(() => nowHm(now));
  const [error, setError] = useState("");
  return (
    <Modal open onClose={onClose} title="Clock someone in">
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const at = ukTimeToIso(today, hm);
          if (!who) return setError("Pick who to clock in.");
          if (!at) return setError("Enter a time like 07:45.");
          const p = { crewId: who, jobId: job || undefined, at, by: "office" as const };
          try {
            clockIn(structuredClone(db), { ...p, now: Date.now() });
          } catch (err) {
            return setError((err as Error).message);
          }
          run((d) => clockIn(d, { ...p, now: Date.now() }), `${db.crew.find((c) => c.id === who)?.name} clocked in at ${hm}.`);
          onClose();
        }}
      >
        <Field label="Who">
          <Select value={who} onChange={(e) => { setWho(e.target.value); setJob(jobsToClock(db, e.target.value, now).find((j) => j.mine)?.id ?? ""); }}>
            {free.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Job">
          <Select value={job} onChange={(e) => setJob(e.target.value)}>
            <option value="">No job (yard, office, travel)</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.mine ? "★ " : ""}{j.title}{j.customer ? `, ${j.customer}` : ""}</option>)}
          </Select>
        </Field>
        <Field label="Started at" hint="Today, UK time"><Input type="time" value={hm} onChange={(e) => setHm(e.target.value)} required /></Field>
        <FormError>{error}</FormError>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit"><Clock size={16} /> Clock in</Button></div>
      </form>
    </Modal>
  );
}

function ClockOutDialog({ db, crewId, onClose, run }: { db: FleetDB; crewId: string; onClose: () => void; run: Run }) {
  const [now] = useState(() => Date.now());
  const [hm, setHm] = useState(() => nowHm(now));
  const [error, setError] = useState("");
  const c = db.crew.find((x) => x.id === crewId);
  return (
    <Modal open onClose={onClose} title={`Clock out ${c?.name ?? ""}`}>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const at = ukTimeToIso(dayOf(now), hm);
          if (!at) return setError("Enter a time like 16:30.");
          try {
            clockOut(structuredClone(db), { crewId, at, by: "office", now: Date.now() });
          } catch (err) {
            return setError((err as Error).message);
          }
          run((d) => clockOut(d, { crewId, at, by: "office", now: Date.now() }), `${c?.name} clocked out at ${hm}.`);
          onClose();
        }}
      >
        <Field label="Finished at" hint="Today, UK time"><Input type="time" value={hm} onChange={(e) => setHm(e.target.value)} required /></Field>
        <FormError>{error}</FormError>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit"><LogOut size={16} /> Clock out</Button></div>
      </form>
    </Modal>
  );
}

function ShiftDialog({ db, ts, onClose, run }: { db: FleetDB; ts?: Timesheet; onClose: () => void; run: Run }) {
  const [now] = useState(() => Date.now());
  const today = dayOf(now);
  const [who, setWho] = useState(ts?.crewId ?? db.crew.find((c) => c.status === "active")?.id ?? "");
  const [job, setJob] = useState(ts?.jobId ?? "");
  const [day, setDay] = useState(ts?.date ?? addDays(today, -1));
  const [inHm, setInHm] = useState(ts ? ukHm(ts.clockIn) : "07:30");
  const [outHm, setOutHm] = useState(ts?.clockOut ? ukHm(ts.clockOut) : ts?.ask ? ukHm(ts.ask.out) : ts ? "" : "16:30");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const jobs = db.jobs.filter((j) => j.kind === "job" && j.status !== "cancelled" && j.date <= day && (j.endDate ?? j.date) >= addDays(day, -14)).sort((a, b) => Number(b.crewIds.includes(who)) - Number(a.crewIds.includes(who)));
  const c = db.crew.find((x) => x.id === who);
  return (
    <Modal open onClose={onClose} title={ts ? `${c?.name ?? "Shift"}, ${fmtDay(ts.date)}` : "Add a shift"} wide>
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const inIso = ukTimeToIso(day, inHm);
          if (!inIso) return setError("Enter a start time like 07:30.");
          let outIso: string | undefined;
          if (outHm) {
            const sameDay = ukTimeToIso(day, outHm)!;
            // a finish time earlier than the start is the next morning (night work)
            outIso = sameDay && Date.parse(sameDay) <= Date.parse(inIso) ? ukTimeToIso(addDays(day, 1), outHm)! : sameDay;
          }
          const p = { id: ts?.id, crewId: who, jobId: job || undefined, inIso, outIso, reason: reason.trim() || undefined };
          try {
            saveShift(structuredClone(db), { ...p, now: Date.now() });
          } catch (err) {
            return setError((err as Error).message);
          }
          run((d) => saveShift(d, { ...p, now: Date.now() }), ts ? "Shift updated." : "Shift added.");
          onClose();
        }}
      >
        {ts?.ask && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm sm:col-span-2">They forgot to clock out and said they finished at <b>{ukHm(ts.ask.out)}</b>. Saving with a finish time approves it.</p>}
        <Field label="Who">
          <Select value={who} onChange={(e) => setWho(e.target.value)}>{db.crew.map((x) => <option key={x.id} value={x.id}>{x.name}{x.status !== "active" ? " (left)" : ""}</option>)}</Select>
        </Field>
        <Field label="Day"><Input type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} /></Field>
        <Field label="Job" className="sm:col-span-2">
          <Select value={job} onChange={(e) => setJob(e.target.value)}>
            <option value="">No job (yard, office, travel)</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.crewIds.includes(who) ? "★ " : ""}{j.title}{j.customer ? `, ${j.customer}` : ""}</option>)}
            {ts?.jobId && !jobs.some((j) => j.id === ts.jobId) && <option value={ts.jobId}>{jobLabel(db, ts.jobId)}</option>}
          </Select>
        </Field>
        <Field label="Started"><Input type="time" value={inHm} onChange={(e) => setInHm(e.target.value)} required /></Field>
        <Field label="Finished" hint={day === today ? "Leave empty if they're still working" : undefined}><Input type="time" value={outHm} onChange={(e) => setOutHm(e.target.value)} required={day !== today} /></Field>
        <Field label="Reason for the change (kept on record)" className="sm:col-span-2"><Input value={reason} maxLength={80} onChange={(e) => setReason(e.target.value)} placeholder={ts ? "e.g. forgot to clock out, rang to say 4:30" : "e.g. phone was dead"} /></Field>
        {ts?.changes?.length ? (
          <div className="text-xs text-steel sm:col-span-2">
            <b>History:</b>
            <ul className="mt-1 list-disc pl-5">{ts.changes.map((x, i) => <li key={i}>{new Date(x.at).toLocaleDateString("en-GB")}: {x.what}</li>)}</ul>
          </div>
        ) : null}
        <FormError>{error}</FormError>
        <div className="flex flex-wrap justify-between gap-2 sm:col-span-2">
          {ts ? <Button variant="danger" onClick={() => { if (confirm(`Delete ${c?.name}'s shift on ${fmtDay(ts.date)}? Their hours and pay for it go too.`)) { run((d) => deleteShift(d, ts.id), "Shift deleted."); onClose(); } }}>Delete</Button> : <span />}
          <div className="flex gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit">{ts ? "Save" : "Add the shift"}</Button></div>
        </div>
      </form>
    </Modal>
  );
}
