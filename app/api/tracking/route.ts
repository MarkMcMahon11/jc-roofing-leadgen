import { getDb } from "@/lib/store";
import { currentUserId } from "@/lib/auth";
import { trackedDeliveries } from "@/lib/biz/tracking";

// Polled by the live tracker every 20 s: deliveries for the signed-in company (all of them for the system owner).
export async function GET() {
  const uid = await currentUserId();
  if (!uid) return new Response("Sign in", { status: 401 });
  const db = await getDb();
  const user = db.users.find((u) => u.id === uid);
  const org = user && db.orgs.find((o) => o.id === user.orgId);
  if (!org) return new Response("Sign in", { status: 401 });
  const scope = org.kind === "supplier" ? { supplierId: org.id } : org.kind === "roofer" ? { rooferId: org.id } : {};
  return Response.json({ now: Date.now(), deliveries: await trackedDeliveries(db, scope, Date.now()) }, { headers: { "Cache-Control": "no-store" } });
}
