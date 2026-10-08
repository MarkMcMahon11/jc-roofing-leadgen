"use server";
import { act, fail, no, type Result } from "../act";
import { canManage } from "./common";
import { stormAlert } from "./repeat";

/** Turn yearly reminders and storm alerts on or off for one customer. */
export async function setCustomerReminders(customerId: string, off: boolean): Promise<Result> {
  if (typeof customerId !== "string" || customerId.length > 40 || typeof off !== "boolean") return fail("Invalid request.");
  return act((db, { user, org }) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can change this.");
    const c = db.customers.find((x) => x.id === customerId && x.rooferId === org.id) ?? no("Customer not found.");
    c.remindersOff = off || undefined;
    return c.id;
  });
}

/** Queue a storm alert to past customers in the chosen towns. Result id = "<sent>|<skipped>". */
export async function sendStormAlert(input: { towns: string[] | "all"; body: string }): Promise<Result> {
  const towns = input?.towns;
  const body = typeof input?.body === "string" ? input.body.trim() : "";
  if (towns !== "all" && (!Array.isArray(towns) || !towns.length || towns.length > 50 || towns.some((t) => typeof t !== "string" || t.length > 60))) return fail("Choose at least one town.");
  if (body.length < 10) return fail("Write the message first.");
  if (body.length > 320) return fail("Keep it short — 320 characters at most (two texts).");
  return act((db, { user, org }) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can send storm alerts.");
    const r = stormAlert(db, org.id, towns, body, Date.now());
    if (!r.sent) no(r.skipped ? `Nobody to send to: ${r.skipped} customer${r.skipped === 1 ? "" : "s"} opted out, have no number, or were alerted in the last 2 days.` : "No past customers in those towns.");
    return `${r.sent}|${r.skipped}`;
  });
}
