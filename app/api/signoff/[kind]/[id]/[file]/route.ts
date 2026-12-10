import { getDb } from "@/lib/store";
import { currentUserId } from "@/lib/auth";
import { photoType, readPhoto } from "@/lib/photos";
import type { Db } from "@/lib/types";

/** Which stored sign-off a URL points at, and which companies may see it. */
function find(db: Db, kind: string, id: string): { s?: { name: string; sig?: string; photo?: string }; orgs: string[] } {
  if (kind === "order" || kind === "roof") {
    const o = db.orders.find((x) => x.id === id);
    return { s: kind === "order" ? o?.handover : o?.roofReceived, orgs: o ? [o.supplierId, o.rooferId] : [] };
  }
  if (kind === "po") { const p = db.purchaseOrders.find((x) => x.id === id); return { s: p?.handover, orgs: p ? [p.supplierId] : [] }; }
  if (kind === "job") { const j = db.jobs.find((x) => x.id === id); return { s: j?.signoff, orgs: j ? [j.rooferId] : [] }; }
  return { orgs: [] };
}

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Sample-data signatures (no stored image): the name in handwriting style. */
const demoSig = (name: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 300" width="720" height="300"><rect width="720" height="300" fill="#fff"/>` +
  `<text x="360" y="196" text-anchor="middle" font-family="Segoe Script, Snell Roundhand, Brush Script MT, Apple Chancery, cursive" font-style="italic" font-size="${Math.max(34, Math.min(78, 1100 / Math.max(6, name.length)))}" fill="#111827">${esc(name)}</text>` +
  `<path d="M70 226 C 220 214, 470 236, 650 220" stroke="#111827" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;

const HEADERS = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" };

// Serves a sign-off's signature or photo only to people at the companies involved, or the system owner.
export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; id: string; file: string }> }) {
  const { kind, id, file } = await params;
  const uid = await currentUserId();
  if (!uid) return new Response("Sign in", { status: 401 });
  const db = await getDb();
  const user = db.users.find((u) => u.id === uid);
  const org = user && db.orgs.find((o) => o.id === user.orgId);
  const { s, orgs } = find(db, kind, id);
  const key = file === "sig" ? s?.sig : file === "photo" ? s?.photo : undefined;
  if (!org || !s || !key || (org.kind !== "platform" && !orgs.includes(org.id))) return new Response("Not found", { status: 404 });
  if (key === "demo") return new Response(demoSig(s.name), { headers: { ...HEADERS, "Content-Type": "image/svg+xml" } });
  const bytes = await readPhoto(key).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: { ...HEADERS, "Content-Type": photoType(key) } });
}
