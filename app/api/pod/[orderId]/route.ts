import { getDb } from "@/lib/store";
import { currentUserId } from "@/lib/auth";
import { readPhoto } from "@/lib/photos";

// Serves an order's proof-of-delivery photo only to people at the supplier, the roofer, or the system owner.
export async function GET(_req: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const uid = await currentUserId();
  if (!uid) return new Response("Sign in", { status: 401 });
  const db = await getDb();
  const user = db.users.find((u) => u.id === uid);
  const org = user && db.orgs.find((o) => o.id === user.orgId);
  const order = db.orders.find((o) => o.id === orderId);
  if (!org || !order?.podPhoto || (org.kind !== "platform" && org.id !== order.supplierId && org.id !== order.rooferId)) return new Response("Not found", { status: 404 });
  const bytes = await readPhoto(order.podPhoto);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}
