import { getDb } from "@/lib/store";
import { currentUserId } from "@/lib/auth";
import { inboundDeliveries } from "@/lib/biz/inbound";

// Polled by the inbound tracker: lorries coming in from manufacturers to the signed-in supplier's yard.
export async function GET() {
  const uid = await currentUserId();
  if (!uid) return new Response("Sign in", { status: 401 });
  const db = await getDb();
  const user = db.users.find((u) => u.id === uid);
  const org = user && db.orgs.find((o) => o.id === user.orgId);
  if (!org || org.kind !== "supplier") return new Response("Suppliers only", { status: 403 });
  return Response.json({ now: Date.now(), inbound: await inboundDeliveries(db, org.id, Date.now()) }, { headers: { "Cache-Control": "no-store" } });
}
