// Two-way messages. A company's office staff share one inbox (supplier: manager + counter; roofer: owner + office);
// a homeowner and someone looking for roofing work (an applicant) each have their own. Who may write to whom:
//  - supplier ↔ roofer: they have orders between them, or the roofer has the supplier as preferred / trusted;
//  - roofer ↔ homeowner: the homeowner sent that roofer a request it hasn't declined or withdrawn from;
//  - roofer ↔ applicant: any roofer may write to someone on the network feed; the applicant answers (see allowed()).
// Pure functions: the actions in inbox-actions.ts re-check all of this on the server before every write.
import type { Conversation, Db, Org, Party, Role } from "../types";

export const partyKey = (p: Party) => `${p.kind}:${p.id}`;
export const sameParty = (a: Party, b: Party) => a.kind === b.kind && a.id === b.id;
export const orgParty = (id: string): Party => ({ kind: "org", id });
export const homeParty = (id: string): Party => ({ kind: "home", id });
export const applicantParty = (id: string): Party => ({ kind: "applicant", id });
export function parseParty(key: string): Party | null {
  const m = /^(org|home|applicant):([A-Za-z0-9_-]{1,40})$/.exec(key);
  return m ? { kind: m[1] as Party["kind"], id: m[2] } : null;
}

/** Roles that read and write their company's inbox. */
export const INBOX_ROLES: Role[] = ["manager", "counter", "owner", "office"];
export const canUseInbox = (role: Role) => INBOX_ROLES.includes(role);

export const partyName = (db: Db, p: Party) =>
  p.kind === "org" ? (db.orgs.find((o) => o.id === p.id)?.name ?? "A company")
    : p.kind === "applicant" ? (db.applicants.find((a) => a.id === p.id)?.name ?? "An applicant")
      : (db.homeowners.find((h) => h.id === p.id)?.name.replace(/ \(demo\)$/, "") ?? "A homeowner");

/** Who a company may write to: the companies it deals with, and (roofers) the homeowners who asked it for work. */
export function contactsFor(db: Db, org: Org): Party[] {
  const out = new Map<string, Party>();
  const add = (p: Party) => out.set(partyKey(p), p);
  if (org.kind === "supplier") {
    for (const o of db.orders) if (o.supplierId === org.id) add(orgParty(o.rooferId));
    for (const r of db.orgs) if (r.kind === "roofer" && (r.preferred === org.id || r.trusted?.includes(org.id))) add(orgParty(r.id));
  } else if (org.kind === "roofer") {
    for (const o of db.orders) if (o.rooferId === org.id) add(orgParty(o.supplierId));
    for (const id of [org.preferred, ...(org.trusted ?? [])]) if (id && db.orgs.some((s) => s.id === id && s.kind === "supplier")) add(orgParty(id));
    for (const h of homeContacts(db, org.id)) add(homeParty(h));
  }
  return [...out.values()].filter((p) => p.kind === "home" || db.orgs.some((o) => o.id === p.id));
}

/** Homeowners a roofer may write to (and who may write to it). */
export function homeContacts(db: Db, rooferId: string): string[] {
  return [...new Set(db.serviceRequests.filter((r) => r.offers.some((x) => x.rooferId === rooferId && (x.status === "sent" || x.status === "accepted"))).map((r) => r.homeownerId))];
}

/** Roofers a homeowner may write to. */
export function roofersForHome(db: Db, homeownerId: string): string[] {
  return [...new Set(db.serviceRequests.filter((r) => r.homeownerId === homeownerId).flatMap((r) => r.offers.filter((x) => x.status === "sent" || x.status === "accepted").map((x) => x.rooferId)))]
    .filter((id) => db.orgs.some((o) => o.id === id && o.kind === "roofer"));
}

export const allowed = (db: Db, from: Party, to: Party) => {
  if (sameParty(from, to)) return false;
  // Recruitment: a roofing company may write to anyone on the network feed (and keep talking once it has);
  // the applicant may only answer companies that wrote to them first.
  if (from.kind === "applicant") return to.kind === "org" && db.applicants.some((a) => a.id === from.id) && !!convoWith(db, from, to);
  if (to.kind === "applicant") {
    const a = db.applicants.find((x) => x.id === to.id);
    const org = from.kind === "org" ? db.orgs.find((o) => o.id === from.id) : undefined;
    return !!a && org?.kind === "roofer" && (a.status === "open" || !!convoWith(db, from, to));
  }
  if (from.kind === "home") return to.kind === "org" && roofersForHome(db, from.id).includes(to.id);
  const org = db.orgs.find((o) => o.id === from.id);
  return !!org && contactsFor(db, org).some((p) => sameParty(p, to));
};

export const convoWith = (db: Db, a: Party, b: Party) => db.conversations.find((c) => (sameParty(c.a, a) && sameParty(c.b, b)) || (sameParty(c.a, b) && sameParty(c.b, a)));
export const other = (c: Conversation, me: Party) => (sameParty(c.a, me) ? c.b : c.a);
export const mine = (db: Db, me: Party) => db.conversations.filter((c) => sameParty(c.a, me) || sameParty(c.b, me)).sort((x, y) => y.updatedAt.localeCompare(x.updatedAt));

/** Messages the other side sent after this party last read the conversation. */
export function unreadIn(c: Conversation, me: Party) {
  const seen = c.seen[partyKey(me)] ?? "";
  return c.messages.filter((m) => !sameParty(m.from, me) && m.at > seen).length;
}
export const unreadTotal = (db: Db, me: Party) => mine(db, me).reduce((s, c) => s + unreadIn(c, me), 0);
