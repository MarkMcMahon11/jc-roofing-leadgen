import "server-only";
// Shared write plumbing for every "use server" actions file. NOT a server-actions file itself, so nothing here is
// callable from the browser: only the exported actions that wrap it are.
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { mutateDb } from "./store";
import { SESSION_COOKIE, verifySession } from "./session";
import { autoDraft } from "./engine";
import { deliverSoon } from "./deliver";
import type { Db, Notification, Role, User } from "./types";

export type Result = { ok: true; id?: string } | { ok: false; error: string };
export const fail = (error: string): Result => ({ ok: false, error });

export class UserError extends Error {}
export const no = (msg: string): never => {
  throw new UserError(msg);
};

export async function who(db: Db) {
  const uid = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  const user = db.users.find((u) => u.id === uid);
  const org = user && db.orgs.find((o) => o.id === user.orgId);
  if (!user || !org) no("Please sign in again.");
  return { user: user!, org: org! };
}

/** Run a change against the database as the signed-in user. */
export async function act(fn: (db: Db, me: { user: User; org: Db["orgs"][number] }, now: string) => string | void): Promise<Result> {
  const uid = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!uid) return fail("Please sign in again.");
  try {
    const id = await mutateDb((db) => {
      const user = db.users.find((u) => u.id === uid);
      const org = user && db.orgs.find((o) => o.id === user.orgId);
      if (!user || !org) no("Please sign in again.");
      const r = fn(db, { user: user!, org: org! }, new Date().toISOString());
      // After any change, top up the auto-drafted purchase orders and tell the manager about new ones.
      for (const s of db.orgs.filter((o) => o.kind === "supplier")) {
        const before = new Set(db.purchaseOrders.filter((p) => p.auto && p.status === "draft").flatMap((p) => p.lines.map((l) => `${p.id}|${l.sku}`)));
        if (autoDraft(db, s.id, Date.now()) > 0) {
          const fresh = db.purchaseOrders.filter((p) => p.supplierId === s.id && p.auto && p.status === "draft").flatMap((p) => p.lines.filter((l) => !before.has(`${p.id}|${l.sku}`)).map((l) => db.products.find((x) => x.sku === l.sku && x.supplierId === s.id)?.name ?? l.sku));
          if (fresh.length) notify(db, s.id, `Purchase order ready to approve: ${fresh.slice(0, 3).join(", ")}${fresh.length > 3 ? ` +${fresh.length - 3} more` : ""}`, "/s/reorder", "action", ["manager"]);
        }
      }
      return r;
    });
    revalidatePath("/", "layout");
    deliverSoon(); // any texts / emails this change queued go out once the answer is on its way (real companies only)
    return { ok: true, id: id || undefined };
  } catch (e) {
    if (e instanceof UserError) return fail(e.message);
    console.error("[action]", e);
    return fail("Something went wrong saving that. Please try again.");
  }
}

export const nextId = (db: Db, p: string) => `${p}${(++db.counters.id).toString(36)}`;

export function notify(db: Db, orgId: string, text: string, href: string, level: Notification["level"] = "info", roles?: Role[], userId?: string) {
  db.notifications.unshift({ id: nextId(db, "n"), at: new Date().toISOString(), orgId, roles, text, href, level, readBy: [], ...(userId ? { userId } : {}) });
  const mine = db.notifications.filter((n) => n.orgId === orgId);
  if (mine.length > 300) {
    const drop = new Set(mine.slice(300).map((n) => n.id));
    db.notifications = db.notifications.filter((n) => !drop.has(n.id));
  }
}

