"use server";
// Supplier manager: add someone to the team, or take off someone added by mistake before they've done any work.
import { act, fail, nextId, no, type Result } from "../act";
import { hasHistory, STAFF_ROLES } from "./staff";
import { normalizePhone, ukDisplay } from "../phone-login";

const clean = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, 60) : "");

/** Add a yard picker, driver or counter. They show in "Team today", can be named on orders, and (demo) in "View as". */
export async function addStaff(v: { name: string; role: string; phone?: string }): Promise<Result> {
  if (!v || typeof v !== "object") return fail("Invalid request.");
  const name = clean(v.name);
  const role = STAFF_ROLES.find((r) => r === v.role);
  if (name.length < 2) return fail("Enter their name.");
  if (!role) return fail("Choose what they do.");
  const rawPhone = typeof v.phone === "string" ? v.phone.trim() : "";
  const phone = rawPhone ? normalizePhone(rawPhone) : null;
  if (rawPhone && !phone) return fail("That mobile number doesn't look right. Use a UK mobile like 07700 900101, or leave it empty.");
  return act((db, { user, org }) => {
    if (org.kind !== "supplier" || user.role !== "manager") no("Only the manager can add staff.");
    if (db.users.some((u) => u.orgId === org.id && u.name.toLowerCase() === name.toLowerCase())) no(`${name} is already on the team.`);
    const taken = phone ? db.users.find((u) => u.phone === phone) : undefined;
    if (taken) no(`${ukDisplay(phone!)} is already used to sign in by ${taken.orgId === org.id ? taken.name : "someone at another company"}.`);
    const id = nextId(db, "staff-");
    db.users.push({ id, orgId: org.id, name, role, ...(phone ? { phone } : {}) });
    return id;
  });
}

/** Take someone off the team: only someone with no work on record, and never yourself. */
export async function removeStaff(id: string): Promise<Result> {
  if (typeof id !== "string") return fail("Invalid request.");
  return act((db, { user, org }) => {
    if (org.kind !== "supplier" || user.role !== "manager") no("Only the manager can change the team.");
    const u = db.users.find((x) => x.id === id && x.orgId === org.id);
    if (!u) return no("They're not on your team.");
    if (u.id === user.id) no("You can't take yourself off the team.");
    if (u.role === "manager") no("Managers are set up with the company and can't be removed here.");
    if (hasHistory(db, u.id)) no(`${u.name} has work on record, so they stay on the team to keep the history right.`);
    db.users = db.users.filter((x) => x.id !== id);
    db.notifications = db.notifications.filter((n) => n.userId !== id);
    db.legalAcceptances = db.legalAcceptances.filter((a) => a.userId !== id);
    db.dataRequests = db.dataRequests.filter((r) => r.userId !== id);
  });
}
