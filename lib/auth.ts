import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "./store";
import { SESSION_COOKIE, verifySession } from "./session";
import type { Db, Org, Role, User } from "./types";

export type Me = { user: User; org: Org; db: Db };

export async function currentUserId() {
  return verifySession((await cookies()).get(SESSION_COOKIE)?.value);
}

/** The signed-in person, their organisation and the data. Redirects home if not signed in or on the wrong side. */
export const homeFor = (kind: Org["kind"]) => (kind === "roofer" ? "/r" : kind === "supplier" ? "/s" : "/admin");

export async function requireMe(side?: Org["kind"], roles?: Role[]): Promise<Me> {
  const uid = await currentUserId();
  if (!uid) redirect("/");
  const db = await getDb();
  const user = db.users.find((u) => u.id === uid);
  const org = user && db.orgs.find((o) => o.id === user.orgId);
  if (!user || !org) redirect("/");
  if (side && org.kind !== side) redirect(homeFor(org.kind));
  if (roles && !roles.includes(user.role)) redirect(homeFor(org.kind));
  return { user, org, db };
}

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  office: "Office",
  crew: "Squad leader",
  manager: "Owner / manager",
  counter: "Counter",
  yard: "Yard picker",
  driver: "Driver",
  platform: "System owner",
};
