// Privacy & legal records in the network document (pure: no I/O). Wording and versions live in lib/legal.ts.
import type { DataRequest, Db, LegalAcceptance, Org, Role, User } from "../types";
import { cleanConsents, COMPANY_ROLES, LEGAL_VERSION, requiredDone } from "../legal";
import { companyName } from "./common";

const MAX_ACCEPTANCES = 5000;

/** Record that `user` accepted the current version with these consents. Returns the record, or an error message. */
export function recordAcceptance(db: Db, user: User, org: Org, input: { version: unknown; consents: unknown; userAgent?: unknown }, now: string): LegalAcceptance | string {
  if (input.version !== LEGAL_VERSION) return "This agreement has been updated. Please reload the page.";
  const consents = cleanConsents(input.consents);
  if (!consents) return "Invalid request.";
  if (!requiredDone(consents, user.role)) return "Please tick the required boxes first.";
  const last = latestAcceptance(db, user.id);
  if (last && last.version === LEGAL_VERSION && JSON.stringify(last.consents) === JSON.stringify(consents)) return last; // nothing changed
  const ua = typeof input.userAgent === "string" ? input.userAgent.slice(0, 120) : undefined;
  const rec: LegalAcceptance = {
    id: `la${(++db.counters.id).toString(36)}`, userId: user.id, role: user.role, orgId: org.id, company: companyName(org), name: user.name,
    version: LEGAL_VERSION, consents, at: now, userAgent: ua,
  };
  db.legalAcceptances.unshift(rec);
  if (db.legalAcceptances.length > MAX_ACCEPTANCES) db.legalAcceptances.length = MAX_ACCEPTANCES;
  return rec;
}

export const latestAcceptance = (db: Db, userId: string) => db.legalAcceptances.find((a) => a.userId === userId);

/** The current SA + DPA acceptance for a company (by its owner / office / manager), if any. */
export const companyAgreement = (db: Db, orgId: string, version = LEGAL_VERSION) =>
  db.legalAcceptances.find((a) => a.orgId === orgId && a.version === version && a.consents.sa_dpa === true && COMPANY_ROLES.includes(a.role));

/** Acceptance records this person may see: the system owner sees all, owners/managers their company's, everyone else their own. */
export function visibleAcceptances(db: Db, user: User): LegalAcceptance[] {
  if (user.role === "platform") return db.legalAcceptances;
  if (COMPANY_ROLES.includes(user.role)) return db.legalAcceptances.filter((a) => a.orgId === user.orgId);
  return db.legalAcceptances.filter((a) => a.userId === user.id);
}
export function visibleRequests(db: Db, user: User): DataRequest[] {
  if (user.role === "platform") return db.dataRequests;
  if (COMPANY_ROLES.includes(user.role)) return db.dataRequests.filter((r) => r.orgId === user.orgId);
  return db.dataRequests.filter((r) => r.userId === user.id);
}

/** Who at a company is told about a deletion request. */
export const adminRoles = (kind: Org["kind"]): Role[] => (kind === "roofer" ? ["owner", "office"] : kind === "supplier" ? ["manager"] : ["platform"]);

/** Everything the app holds that is directly about this signed-in person (for "Download my data"). */
export function myData(db: Db, user: User) {
  const org = db.orgs.find((o) => o.id === user.orgId);
  const worker = user.workerId ? db.workers.find((w) => w.id === user.workerId) : undefined;
  return {
    exportedAt: new Date().toISOString(),
    you: { id: user.id, name: user.name, role: user.role, company: org ? companyName(org) : undefined },
    workerRecord: worker && { ...worker, invite: undefined }, // never export sign-up links
    timesheets: worker ? db.timesheets.filter((t) => t.workerId === worker.id) : [],
    ordersYouPlaced: db.orders.filter((o) => o.placedBy === user.id).map((o) => ({ id: o.id, at: o.createdAt, status: o.status })),
    legalAcceptances: db.legalAcceptances.filter((a) => a.userId === user.id),
    dataRequests: db.dataRequests.filter((r) => r.userId === user.id),
  };
}
