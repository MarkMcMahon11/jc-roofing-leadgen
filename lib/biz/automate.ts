// The daily automatic run: payment chasing, review requests, yearly reminders and safety reminders for every roofing
// company. Pure (mutates db); each step is idempotent, so running it twice in a day sends nothing new.
import type { Db } from "../types";
import { automateMoney } from "./money";
import { automateRepeat } from "./repeat";
import { automateSafety } from "./safety";
import { notifyAlerts } from "./notify-alerts";

export function runAutomations(db: Db, now: number) {
  const r = { chases: automateMoney(db, now), customerMessages: automateRepeat(db, now), safetyReminders: automateSafety(db, now) };
  return { ...r, notifications: notifyAlerts(db, now) };
}
