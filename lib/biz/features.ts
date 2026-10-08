// The new back-office features, with plain how-to steps. Used for the "What's new" guide page and the one-off
// "new feature is live" notifications each roofing company gets.
import type { Db } from "../types";

export type Feature = { id: string; title: string; what: string; steps: string[]; href: string; roles?: ("owner" | "office" | "crew")[] };

export const FEATURES: Feature[] = [
  { id: "jobs", title: "Jobs", href: "/r/jobs", what: "Every job in one place: customer, address, crew, dates, materials ordered, safety, photos, invoices and profit.", steps: ["Open Jobs and press + New job (or open an existing one).", "Set the start date and crew when the customer says yes, then press “Customer accepted — book it”.", "Order materials from the job page, so every order is tied to the job.", "Press “Start job on site” on day one and “Job finished” at the end — invoices, the customer report and the review request follow from that."] },
  { id: "weather-map", title: "Live weather map", href: "/r/weather", what: "Live rain radar and the 48-hour forecast over D&G, with rain, hail and snow animated and every job site marked go, caution or stop.", steps: ["Open Weather map. Press ▶ to play the last 2 hours of real radar, then the forecast.", "Drag the timeline to any hour — job pins turn green, amber or red for that hour.", "Press 3D view to see the hills; pinch or right-drag to tilt and turn.", "Check “Best working windows” before you send a squad out."] },
  { id: "schedule", title: "Weather-aware schedule", href: "/r/schedule", what: "The next 14 days of jobs with the forecast for each day, and a one-tap move to the next dry day.", steps: ["Open Schedule — jobs at risk are listed at the top with the reason (gusts, rain).", "Press “Move to …” to shift a job to the suggested dry start.", "The customer and the crew get a text with the new date automatically."] },
  { id: "money", title: "Invoices & getting paid", href: "/r/money", roles: ["owner", "office"], what: "Raise deposit, stage and final invoices from a job, send the customer a link, and let the system chase late payers for you.", steps: ["On a job, press Deposit or Final invoice.", "Pick VAT: standard 20%, reverse charge (for VAT-registered contractors) or none.", "Copy the customer link or press Resend. Unpaid invoices are chased automatically at 7, 14 and 30 days.", "Press Mark paid when the money lands."] },
  { id: "cis", title: "CIS & accountant export", href: "/r/money/cis", roles: ["owner", "office"], what: "Monthly CIS figures for every subcontractor from their timesheets, and one-click exports for Xero or QuickBooks.", steps: ["Open Money → CIS and pick the tax month (6th to 5th).", "Check each subby's labour, deduction (0 / 20 / 30%) and net pay — these are your CIS300 return figures.", "Download the CSV, or use the Xero / QuickBooks export on the Money page for your accountant."] },
  { id: "safety", title: "Safety & legal paperwork", href: "/r/safety", what: "RAMS per job, weekly scaffold inspections, skips and waste transfer notes, road permits, asbestos checks and card expiries — with reminders.", steps: ["On each job, the crew taps “I've read it” on the RAMS before starting.", "Record the scaffold inspection every 7 days — you're reminded when it's due.", "Add the waste transfer note ref when the skip is collected.", "Older buildings show an asbestos warning until the survey is clear."] },
  { id: "team", title: "Team & subcontractors", href: "/r/team", roles: ["owner", "office"], what: "Your crew and subbies with day rates, CSCS / IPAF cards, insurance and CIS status — expiries flagged before they lapse.", steps: ["Add each worker with their day rate.", "Add their cards with expiry dates.", "For subbies, add UTR, CIS status and insurance expiry."] },
  { id: "hire", title: "Plant & tool hire", href: "/r/hire", roles: ["owner", "office"], what: "Everything on hire, what it's costing, and a red warning when it's still on hire after the job finished.", steps: ["Add hired kit with the job and daily rate.", "Press Off-hire today when it's finished with — the hire company gets the request."] },
  { id: "photos", title: "Photos & customer reports", href: "/r/jobs", what: "Before, during and after photos on every job, a finished-job report and guarantee for the customer, and insurance claim reports.", steps: ["On the job page, take photos and pick before / during / after / damage.", "When it's finished, press “Create customer report link” — the customer gets a tidy report with before/after photos and the guarantee.", "For storm jobs, open the Insurance report and print or save it as PDF for the insurer."] },
  { id: "clock", title: "Clock in on site", href: "/r/clock", what: "The crew clock in and out on their phone at the job; timesheets build themselves.", steps: ["Open Clock in, pick today's job and who you are.", "Press Clock in (allow location if asked) and Clock out at the end of the day.", "The office fixes any missed clock-outs on Timesheets."] },
  { id: "profit", title: "Job profit & leftovers", href: "/r/profit", roles: ["owner", "office"], what: "Quoted price against real labour, materials ordered and hire — see which jobs make money. Log leftover materials for credit or the next job.", steps: ["Open a job to see its profit and margin as it goes.", "Open Profit for the last 60 days, best and worst jobs.", "At the end of a job, log leftovers: return to the supplier for credit, or move to the next job."] },
  { id: "customers", title: "Repeat business & storm alerts", href: "/r/customers", roles: ["owner", "office"], what: "Review requests 3 days after a job, yearly roof-check reminders, and a storm alert to past customers in one tap.", steps: ["Reviews and yearly reminders go out by themselves each morning.", "When a storm is forecast, open Customers → Storm warning, pick the towns and send.", "Customers who don't want messages can be switched off."] },
  { id: "messages", title: "Messages sent for you", href: "/r/outbox", roles: ["owner", "office"], what: "Every text and email the system writes — chases, date changes, reviews, reminders, storm alerts — in one list.", steps: ["Open Messages to see what was sent and why.", "They show as “queued” until your text / email account is connected, then go out for real."] },
];

/** Give every roofing company a one-off notification per feature (skips any it already has). */
export function announceFeatures(db: Db, now = new Date().toISOString()) {
  let added = 0;
  for (const org of db.orgs.filter((o) => o.kind === "roofer")) {
    for (const f of FEATURES) {
      const href = `/r/guide#${f.id}`;
      if (db.notifications.some((n) => n.orgId === org.id && n.href === href)) continue;
      db.notifications.push({ id: `nf_${org.id}_${f.id}`, at: now, orgId: org.id, roles: f.roles, text: `New: ${f.title} — ${f.what}`, href, level: "info", readBy: [] });
      added++;
    }
  }
  return added;
}
