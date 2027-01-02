"use server";
import { z } from "zod";
import { act, fail, no, nextId, type Result } from "../act";
import type { Db, Org, User, Worker } from "../types";

const Id = z.string().min(1).max(60);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");

const WorkerIn = z.object({
  id: Id.optional(),
  name: z.string().trim().min(2, "Name").max(80),
  phone: z.string().trim().max(30),
  kind: z.enum(["employee", "subcontractor"]),
  trade: z.string().trim().min(2, "Trade").max(40),
  dayRate: z.number({ message: "Day rate" }).min(0).max(2000),
  cisStatus: z.enum(["gross", "net20", "net30"]).optional(),
  utr: z.string().trim().regex(/^(\d{10})?$/, "UTR is 10 digits").optional(),
  verification: z.string().trim().toUpperCase().regex(/^(V\d{10}(\/?[A-Z]{1,2})?)?$/, "HMRC's verification number looks like V1234567890 (with 1 or 2 letters on the end for 30%)").optional(),
  verifiedAt: Day.optional().or(z.literal("")),
  insuranceExpires: Day.optional().or(z.literal("")),
});

function manage(user: User, org: Org) {
  if (org.kind !== "roofer" || user.role !== "owner") no("Only the owner can change the team (day rates and pay).");
}
const workerOf = (db: Db, org: Org, id: string) => db.workers.find((w) => w.id === id && w.rooferId === org.id) ?? no("Not found.");

export async function saveWorker(input: z.input<typeof WorkerIn>): Promise<Result> {
  const p = WorkerIn.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the details.");
  const v = p.data;
  return act((db, { user, org }) => {
    manage(user, org);
    const sub = v.kind === "subcontractor";
    const fields: Pick<Worker, "name" | "phone" | "kind" | "trade" | "dayRate" | "cis" | "insuranceExpires"> = {
      name: v.name, phone: v.phone, kind: v.kind, trade: v.trade, dayRate: v.dayRate,
      cis: sub ? { status: v.cisStatus ?? "net20", utr: v.utr ?? "", ...(v.verification ? { verification: v.verification, verifiedAt: v.verifiedAt || undefined } : {}) } : undefined,
      insuranceExpires: sub ? v.insuranceExpires || undefined : undefined,
    };
    if (v.id) {
      Object.assign(workerOf(db, org, v.id), fields);
      return v.id;
    }
    const w: Worker = { id: nextId(db, "w"), rooferId: org.id, cards: [], active: true, ...fields };
    db.workers.push(w);
    return w.id;
  });
}

const CardIn = z.object({ type: z.string().trim().min(2, "Card type").max(30), number: z.string().trim().max(30), expires: Day });
export async function addCard(workerId: string, input: z.input<typeof CardIn>): Promise<Result> {
  const p = CardIn.safeParse(input);
  if (!Id.safeParse(workerId).success) return fail("Invalid request.");
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the card.");
  return act((db, { user, org }) => {
    manage(user, org);
    const w = workerOf(db, org, workerId);
    if (w.cards.length >= 20) no("Too many cards.");
    // A renewed card replaces the old one of the same type.
    w.cards = [...w.cards.filter((c) => c.type.toLowerCase() !== p.data.type.toLowerCase()), p.data];
  });
}

export async function removeCard(workerId: string, index: number): Promise<Result> {
  if (!Id.safeParse(workerId).success || !Number.isInteger(index) || index < 0) return fail("Invalid request.");
  return act((db, { user, org }) => {
    manage(user, org);
    const w = workerOf(db, org, workerId);
    if (index >= w.cards.length) no("Card not found.");
    w.cards.splice(index, 1);
  });
}

export async function setWorkerActive(workerId: string, active: boolean): Promise<Result> {
  if (!Id.safeParse(workerId).success || typeof active !== "boolean") return fail("Invalid request.");
  return act((db, { user, org }) => {
    manage(user, org);
    workerOf(db, org, workerId).active = active;
  });
}

/** Morning texts: each crew member gets their job for today / tomorrow; the owner gets a short briefing. */
export async function setCrewDayTexts(on: boolean): Promise<Result> {
  if (typeof on !== "boolean") return fail("Invalid request.");
  return act((db, { user, org }) => {
    manage(user, org);
    org.crewDayTexts = on;
  });
}
