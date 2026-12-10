"use server";
// The ✓ on a "Waiting on you" item: ticks it off for everyone at the company for the rest of today.
import { act, fail, type Result } from "../act";
import { tickReminderIn } from "../reminders";

export async function tickReminder(key: unknown): Promise<Result> {
  if (typeof key !== "string" || !key || key.length > 400) return fail("That item can't be ticked off.");
  return act((db, { user, org }) => { tickReminderIn(db, user, org, key, Date.now()); });
}
