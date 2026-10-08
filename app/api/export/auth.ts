import "server-only";
import { currentUserId } from "@/lib/auth";
import { getDb } from "@/lib/store";
import { canManage } from "@/lib/biz/common";

/** Owner / office of a roofing company, or an HTTP error response. */
export async function moneyUser(): Promise<{ db: Awaited<ReturnType<typeof getDb>>; orgId: string } | Response> {
  const uid = await currentUserId();
  if (!uid) return new Response("Sign in", { status: 401 });
  const db = await getDb();
  const user = db.users.find((u) => u.id === uid);
  const org = user && db.orgs.find((o) => o.id === user.orgId);
  if (!user || !org) return new Response("Sign in", { status: 401 });
  if (org.kind !== "roofer" || !canManage(user.role)) return new Response("Forbidden", { status: 403 });
  return { db, orgId: org.id };
}

export const csvResponse = (body: string, filename: string) =>
  new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
