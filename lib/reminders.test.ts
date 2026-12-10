import { describe, expect, it } from "vitest";
import { seedDb } from "./seed";
import { openReminders, remindersFor, tickReminderIn } from "./reminders";
import type { Db } from "./types";

const NOW = Date.parse("2026-12-10T12:00:00Z");

/** A supplier with at least two staff who share an item on their "Waiting on you" lists. */
function setup() {
  const db: Db = seedDb(NOW);
  for (const org of db.orgs.filter((o) => o.kind === "supplier")) {
    const staff = db.users.filter((u) => u.orgId === org.id);
    for (const a of staff) for (const b of staff) {
      if (a.id === b.id) continue;
      const shared = remindersFor(db, a, org, NOW).find((r) => remindersFor(db, b, org, NOW).some((x) => x.key === r.key));
      if (shared) return { db, org, a, b, key: shared.key };
    }
  }
  throw new Error("seed has no shared reminder");
}

describe("Waiting on you list", () => {
  it("a ✓ from one person takes the item off everyone's list at that company", () => {
    const { db, org, a, b, key } = setup();
    expect(tickReminderIn(db, a, org, key, NOW)).toBe(true);
    expect(openReminders(db, a, org, NOW).some((r) => r.key === key)).toBe(false);
    expect(openReminders(db, b, org, NOW).some((r) => r.key === key)).toBe(false);
    expect(db.reminderTicks).toEqual([expect.objectContaining({ orgId: org.id, key, by: a.id, day: "2026-12-10" })]);
  });

  it("ticks only last the day, and only count where they were made", () => {
    const { db, org, a, key } = setup();
    tickReminderIn(db, a, org, key, NOW);
    const tomorrow = NOW + 24 * 3600_000;
    expect(openReminders(db, a, org, tomorrow).some((r) => r.key === key) || !remindersFor(db, a, org, tomorrow).some((r) => r.key === key)).toBe(true);
    // a stale tick from yesterday is cleared out on the next tick
    db.reminderTicks.push({ orgId: org.id, key: "old", day: "2026-12-09", by: a.id, at: "2026-12-09T09:00:00Z" });
    const other = remindersFor(db, a, org, NOW).find((r) => r.key !== key);
    if (other) tickReminderIn(db, a, org, other.key, NOW);
    else tickReminderIn(db, a, org, "nothing", NOW);
    expect(db.reminderTicks.some((t) => t.day === "2026-12-09")).toBe(false);
  });

  it("can't tick something that isn't on your list (made up, or already gone)", () => {
    const { db, org, a, key } = setup();
    expect(tickReminderIn(db, a, org, "made-up|thing", NOW)).toBe(false);
    tickReminderIn(db, a, org, key, NOW);
    expect(tickReminderIn(db, a, org, key, NOW)).toBe(false); // second tick is a no-op
    expect(db.reminderTicks).toHaveLength(1);
  });

  it("finished work drops off by itself for everyone, without anyone ticking it", () => {
    const db: Db = seedDb(NOW);
    const org = db.orgs.find((o) => o.kind === "supplier")!;
    const staff = db.users.filter((u) => u.orgId === org.id && ["manager", "counter", "yard"].includes(u.role));
    const lorry = remindersFor(db, staff[0], org, NOW).find((r) => /^🚛 PO-\d+/.test(r.text))!;
    expect(lorry).toBeTruthy();
    const po = db.purchaseOrders.find((p) => lorry.text.includes(`${p.id} `))!;
    expect(staff.every((u) => openReminders(db, u, org, NOW).some((r) => r.key === lorry.key))).toBe(true);
    po.status = "received"; po.receivedAt = new Date(NOW).toISOString(); // booked in at the yard
    expect(staff.some((u) => openReminders(db, u, org, NOW).some((r) => r.key === lorry.key))).toBe(false);
  });
});
