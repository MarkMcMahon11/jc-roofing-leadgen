// Muting the red "running late" alert on one device: for an hour, or for the rest of the UK day.
import { addDays, ukTimeToIso } from "./biz/clock";

const HOUR = 60 * 60_000;
export const MUTE_HOUR = HOUR;
const UKDAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });

/** When a mute chosen at `now` ends: an hour from now, or UK midnight tonight (BST/GMT handled). */
export function muteEnd(kind: "hour" | "today", now: number): number {
  if (kind === "hour") return now + HOUR;
  const iso = ukTimeToIso(addDays(UKDAY.format(now), 1), "00:00");
  return iso ? Date.parse(iso) : now + HOUR;
}

/** The saved mute's end time if it is still running, else 0. Junk, past or implausibly far-off values count as not muted. */
export function liveMute(saved: string | null, now: number): number {
  const n = Number(saved);
  return Number.isFinite(n) && n > now && n <= now + 25 * HOUR ? n : 0;
}
