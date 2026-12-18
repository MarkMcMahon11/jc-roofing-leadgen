// The morning round (brought over from the Cairn Campbell WhatsApp assistant): each crew member gets one message with the
// job they're on today and tomorrow — address, day x of y, deliveries due — and the owner gets a short briefing.
// Switched on per company (Team page). Pure (mutates db); running it twice in a day sends nothing new.
import type { Db, Job, Org } from "../types";
import { ymd } from "../format";
import { OPEN } from "../engine";
import { queueMessage } from "./common";
import { remindersFor } from "../reminders";

const DAY = 86_400_000;
const dayNo = (j: Job, day: string) => (j.startDate ? Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${j.startDate}T12:00:00Z`)) / DAY) + 1 : 0);

/** Is this job being worked on that day? (started, within its planned days — or still in progress past them) */
function onDay(j: Job, day: string, today: string) {
  if (j.status === "cancelled" || j.status === "complete" || j.status === "quoted" || !j.startDate) return false;
  if (day < j.startDate) return false;
  const n = dayNo(j, day);
  return n <= Math.max(1, j.days) || (j.status === "in_progress" && day === today);
}

export function crewDayLines(db: Db, org: Org, workerId: string, now: number) {
  const today = ymd(now);
  const tomorrow = ymd(now + DAY);
  const mine = db.jobs.filter((j) => j.rooferId === org.id && j.crewIds.includes(workerId));
  const line = (j: Job, day: string) => {
    const n = dayNo(j, day);
    const deliveries = db.orders.filter((o) => o.jobId === j.id && OPEN.includes(o.status) && o.neededBy === day).map((o) => `${o.id} (${o.window === "am" ? "morning" : o.window === "pm" ? "afternoon" : "any time"})`);
    const outside = db.outsideOrders.filter((o) => o.jobId === j.id && o.status === "confirmed" && o.reply?.date === day).map((o) => o.ref);
    const del = [...deliveries, ...outside];
    return `${j.ref} ${j.title}, ${j.address}${j.address.toLowerCase().includes(j.town.toLowerCase()) ? "" : `, ${j.town}`}${n > 0 && j.days > 1 ? ` (day ${n} of ${j.days})` : ""}${del.length ? `. Materials arriving: ${del.join(", ")}` : ""}`;
  };
  return { today: mine.filter((j) => onDay(j, today, today)).map((j) => line(j, today)), tomorrow: mine.filter((j) => onDay(j, tomorrow, today) && !onDay(j, today, today)).map((j) => line(j, tomorrow)) };
}

export function automateCrewDay(db: Db, now: number): number {
  const today = ymd(now);
  let sent = 0;
  const already = (to: string, reason: string) => db.messages.some((m) => m.to === to && m.reason === reason);
  for (const org of db.orgs.filter((o) => o.kind === "roofer" && o.crewDayTexts)) {
    const at = new Date(now).toISOString();
    for (const w of db.workers.filter((x) => x.rooferId === org.id && x.active && x.phone)) {
      const { today: t, tomorrow: tm } = crewDayLines(db, org, w.id, now);
      if (!t.length && !tm.length) continue;
      const reason = `crew day ${today}`;
      if (already(w.phone, reason)) continue;
      const first = w.name.split(" ")[0];
      const body = [`Morning ${first} — ${org.short}.`, t.length ? `Today: ${t.join(" | ")}` : "Nothing booked for you today.", tm.length ? `Tomorrow: ${tm.join(" | ")}` : ""].filter(Boolean).join("\n");
      queueMessage(db, { orgId: org.id, channel: "whatsapp", to: w.phone, toName: w.name, body, reason }, at);
      sent++;
    }
    // The owner's briefing: what's on today and what's waiting on them
    const owner = db.users.find((u) => u.orgId === org.id && u.role === "owner");
    const reason = `owner briefing ${today}`;
    if (!owner || already("owner", reason)) continue;
    const onSite = db.jobs.filter((j) => j.rooferId === org.id && onDay(j, today, today));
    const deliveries = db.orders.filter((o) => o.rooferId === org.id && OPEN.includes(o.status) && o.neededBy === today).length;
    const waiting = remindersFor(db, owner, org, now);
    const urgent = waiting.filter((r) => r.level === "warning");
    const body = [
      `${org.short} today: ${onSite.length} job${onSite.length === 1 ? "" : "s"} on site${deliveries ? `, ${deliveries} deliver${deliveries === 1 ? "y" : "ies"} due` : ""}.`,
      waiting.length ? `${waiting.length} thing${waiting.length === 1 ? "" : "s"} waiting on you${urgent.length ? `, ${urgent.length} urgent: ${urgent.slice(0, 2).map((r) => r.text).join("; ")}` : ""}.` : "Nothing waiting on you. 👍",
    ].join(" ");
    queueMessage(db, { orgId: org.id, channel: "sms", to: "owner", toName: owner.name, body, reason }, at);
    sent++;
  }
  return sent;
}
