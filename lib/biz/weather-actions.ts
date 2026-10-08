"use server";
import { act, fail, no, notify, type Result } from "../act";
import { canManage, companyName, customerOf, queueMessage } from "./common";
import { contactOf, greetName } from "./repeat";
import { dateOnly, ymd } from "../format";
import { getDb } from "../store";
import { fetchForecast, forecastTown, isSunday, isYmd, jobRisk } from "./weather";

/** Move a booked job to a new start date because of the weather, and text the customer and crew. */
export async function moveJobForWeather(jobId: string, to: string): Promise<Result> {
  if (typeof jobId !== "string" || jobId.length > 40 || !isYmd(to)) return fail("Pick a valid date.");
  if (isSunday(to)) return fail("That's a Sunday — pick a working day.");
  if (to < ymd()) return fail("That date has passed.");
  // Work out the reason from the forecast before taking the write lock (network outside the transaction).
  let reason = "Weather forecast";
  try {
    const db = await getDb();
    const job = db.jobs.find((x) => x.id === jobId);
    const org = job && db.orgs.find((o) => o.id === job.rooferId);
    if (job) {
      const days = jobRisk(job, await fetchForecast(forecastTown(job.town, org?.town)));
      const bad = days.find((d) => d.risk?.level === "stop") ?? days.find((d) => d.risk?.level === "caution");
      if (bad?.risk) reason = `${dateOnly(bad.date)}: ${bad.risk.reason}`;
    }
  } catch {
    // the reason is a nicety: never block the move on it
  }
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can move jobs.");
    const job = db.jobs.find((j) => j.id === jobId && j.rooferId === org.id) ?? no("Job not found.");
    if (job.status !== "booked") no("Only booked jobs can be moved. A job already on site needs a call to the customer.");
    if (!job.startDate) no("This job has no start date yet.");
    if (job.startDate === to) no("The job already starts that day.");
    const from = job.startDate!;
    job.startDate = to;
    job.weatherMoves = [...(job.weatherMoves ?? []), { from, to, at: now, reason: reason.slice(0, 300) }];
    const co = companyName(org);
    const cust = customerOf(db, job);
    const reach = cust && contactOf(cust);
    if (cust && reach) {
      queueMessage(db, {
        orgId: org.id, ...reach, toName: cust.name, subject: reach.channel === "email" ? `Your roof work has moved to ${dateOnly(to)}` : undefined,
        body: `Hi ${greetName(cust.name)}, the weather forecast doesn't suit your ${job.title.toLowerCase()} at ${job.address}, so we've moved the start to ${dateOnly(to)} (was ${dateOnly(from)}). ${org.phone ? `Any problem with the new date, call ${org.phone}.` : "Any problem with the new date, just reply to this message."} – ${co}`,
        reason: "weather move", ref: job.id,
      }, now);
    }
    for (const wid of job.crewIds) {
      const w = db.workers.find((x) => x.id === wid && x.rooferId === org.id);
      if (!w?.phone?.trim()) continue;
      queueMessage(db, { orgId: org.id, channel: "sms", to: w.phone.trim(), toName: w.name, body: `Weather move: ${job.ref} ${job.title}, ${job.address} now starts ${dateOnly(to)} (was ${dateOnly(from)}). – ${co}`, reason: "weather move", ref: job.id }, now);
    }
    notify(db, org.id, `${job.ref} moved to ${dateOnly(to)} for the weather (by ${user.name})`, `/r/jobs/${job.id}`, "info", ["owner", "office", "crew"]);
    return job.id;
  });
}
