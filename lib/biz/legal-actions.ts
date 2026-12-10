"use server";
import { act, fail, no, notify, type Result } from "../act";
import { getDb } from "../store";
import { currentUserId } from "../auth";
import { adminRoles, myData, recordAcceptance } from "./legal";

/** Save the signed-in person's acceptance of the privacy notice / terms (and SA + DPA for owners and managers). */
export async function acceptLegal(input: { version: string; consents: Record<string, boolean>; userAgent?: string }): Promise<Result> {
  if (!input || typeof input !== "object") return fail("Invalid request.");
  return act((db, { user, org }, now) => {
    const r = recordAcceptance(db, user, org, input, now);
    if (typeof r === "string") no(r);
    return (r as { id: string }).id;
  });
}

/** "Ask to delete my data": records the request and tells the company's owner / manager and the system owner. */
export async function requestDeletion(note?: string): Promise<Result> {
  const n = typeof note === "string" ? note.trim().slice(0, 500) : "";
  return act((db, { user, org }, now) => {
    if (db.dataRequests.some((r) => r.userId === user.id && r.status === "open")) no("You already have a deletion request waiting. We'll be in touch.");
    const id = `dr${(++db.counters.id).toString(36)}`;
    db.dataRequests.unshift({ id, userId: user.id, orgId: org.id, name: user.name, role: user.role, kind: "delete", note: n || undefined, at: now, status: "open" });
    if (org.kind !== "platform") notify(db, org.id, `${user.name} asked for their personal data to be deleted. See Legal & privacy.`, "/legal#your-data", "action", adminRoles(org.kind));
    return id;
  });
}

/** JSON of what the app holds about the signed-in person. */
export async function downloadMyData(): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  const uid = await currentUserId();
  if (!uid) return { ok: false, error: "Please sign in again." };
  const db = await getDb();
  const user = db.users.find((u) => u.id === uid);
  if (!user) return { ok: false, error: "Please sign in again." };
  return { ok: true, data: myData(db, user) };
}
