import { expect, it } from "vitest";
import { seedDb } from "../seed";
import { recordJobDelivery } from "./common";

it("a delivery for a job is recorded on the job and the crew are told (WhatsApp + own account)", () => {
  const db = seedDb(Date.parse("2026-10-09T09:00:00Z"));
  db.messages = [];
  const job = db.jobs.find((j) => j.rooferId === "jc" && j.status === "booked" && j.crewIds.length)!;
  const lead = db.users.find((u) => u.id === "jc-crew")!;
  job.crewIds = [...new Set([...job.crewIds, lead.workerId!])];
  recordJobDelivery(db, { id: "HR-9999", jobId: job.id, rooferId: "jc" }, "ordered from Healeys for 2026-10-10 (morning)", "jc-owner", "2026-10-09T09:00:00Z", true);
  expect(job.log?.at(-1)?.text).toMatch(/^HR-9999: ordered from Healeys/);
  expect(db.messages.filter((m) => m.ref === "HR-9999" && m.channel === "whatsapp").length).toBe(job.crewIds.length);
  expect(db.notifications.some((n) => n.userId === lead.id && n.href === "/r/orders/HR-9999")).toBe(true);
  // an order that isn't for a job records nothing
  recordJobDelivery(db, { id: "HR-9998", rooferId: "jc" }, "x", "jc-owner", "2026-10-09T09:00:00Z", true);
  expect(db.messages.some((m) => m.ref === "HR-9998")).toBe(false);
});
