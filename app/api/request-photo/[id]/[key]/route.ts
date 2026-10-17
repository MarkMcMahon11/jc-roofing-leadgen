import { getDb } from "@/lib/store";
import { currentUserId } from "@/lib/auth";
import { readPhoto } from "@/lib/photos";
import { findMe } from "@/lib/biz/homeowner";

// A homeowner's photo of their roof problem. Only for: the homeowner on the device that sent it, the roofers it was sent
// to (still waiting or accepted — not ones who declined, lost an emergency, or weren't chosen), and the system owner.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; key: string }> }) {
  const { id, key } = await params;
  const notFound = () => new Response("Not found", { status: 404 });
  if (!/^[A-Za-z0-9-]+\.jpg$/.test(key)) return notFound();
  const db = await getDb();
  const req = db.serviceRequests.find((r) => r.id === id);
  if (!req || !req.photos?.some((p) => p.key === key)) return notFound();
  let allowed = (await findMe(db))?.id === req.homeownerId;
  if (!allowed) {
    const uid = await currentUserId();
    const user = db.users.find((u) => u.id === uid);
    const org = user && db.orgs.find((o) => o.id === user.orgId);
    allowed = !!org && (org.kind === "platform" || req.offers.some((o) => o.rooferId === org.id && (o.status === "sent" || o.status === "accepted") && o.outcome !== "not_chosen"));
  }
  if (!allowed) return notFound();
  const bytes = await readPhoto(key);
  if (!bytes) return notFound();
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
