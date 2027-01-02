// The daily automatic run: payment chasing, review requests, yearly reminders and safety reminders for every roofing
// company. Pure (mutates db); each step is idempotent, so running it twice in a day sends nothing new.
import type { Db } from "../types";
import { automateMoney } from "./money";
import { automateRepeat } from "./repeat";
import { automateSafety } from "./safety";
import { notifyAlerts } from "./notify-alerts";
import { automateCrewDay } from "./crewday";
import { automateStatements } from "./statements";
import { automateRecruit } from "./recruit";
import { tidyJoinRequests } from "./join";
import { insuranceReminders } from "./protections";

/** Run everything; with `onlyOrg` (a roofing company pressing its own button) nothing touches other companies. */
export type AutomationRun = { chases: number; customerMessages: number; safetyReminders: number; notifications: number; morningTexts: number; statementsDrafted: number; statementChases: number; applicationsExpired: number; joinRequestsDeleted: number; insuranceReminders: number;
  cvFiles: string[]; // CVs of applications deleted in this run: the caller removes the files from storage once the run is saved
};
export function runAutomations(db: Db, now: number, onlyOrg?: string): AutomationRun {
  if (onlyOrg) return scoped(db, onlyOrg, (view) => runAutomations(view, now));
  const r = { chases: automateMoney(db, now), customerMessages: automateRepeat(db, now), safetyReminders: automateSafety(db, now) };
  const st = automateStatements(db, now); // suppliers: last month's statements drafted on the 1st, overdue ones chased
  const rc = automateRecruit(db, now); // network feed: applications past 90 days hidden, old ones deleted
  const joinRequestsDeleted = tidyJoinRequests(db, now); // requests to join, 90 days after they were decided
  const ins = insuranceReminders(db, now); // public liability 30 and 7 days before it ends, and the day after; the network's own policies
  return { ...r, insuranceReminders: ins, notifications: notifyAlerts(db, now), morningTexts: automateCrewDay(db, now), statementsDrafted: st.drafted, statementChases: st.chased, applicationsExpired: rc.expired, joinRequestsDeleted, cvFiles: rc.cvFiles };
}

/** A view of the database holding only one company's records (same objects, so changes stick). */
function scoped<R>(db: Db, orgId: string, fn: (view: Db) => R): R {
  const mine = <T extends { rooferId: string }>(xs: T[]) => xs.filter((x) => x.rooferId === orgId);
  const view: Db = {
    ...db, orgs: db.orgs.filter((o) => o.id === orgId), jobs: mine(db.jobs), customers: mine(db.customers), workers: mine(db.workers),
    timesheets: mine(db.timesheets), invoices: mine(db.invoices), hires: mine(db.hires), leftovers: mine(db.leftovers),
    applicants: [], // the network feed belongs to everyone: a company's own "run now" never touches it
    joinRequests: [], // nor the requests to join the network
  };
  const r = fn(view);
  db.messages = view.messages; // new messages / notifications were added to the view's lists
  db.notifications = view.notifications;
  return r;
}
