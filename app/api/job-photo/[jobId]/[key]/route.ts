import { timingSafeEqual } from "crypto";
import { getDb } from "@/lib/store";
import { currentUserId } from "@/lib/auth";
import { readPhoto } from "@/lib/photos";
import { findMe } from "@/lib/biz/homeowner";

const sameToken = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// Serves a job photo to people at the roofing company, the system owner, the homeowner (their own device), or anyone holding the job's report link.
export async function GET(req: Request, { params }: { params: Promise<{ jobId: string; key: string }> }) {
  const { jobId, key } = await params;
  const notFound = () => new Response("Not found", { status: 404 });
  if (!/^[A-Za-z0-9-]+\.jpg$/.test(key)) return notFound();
  const db = await getDb();
  const job = db.jobs.find((j) => j.id === jobId);
  if (!job || !job.photos.some((p) => p.key === key)) return notFound();
  const t = new URL(req.url).searchParams.get("t") ?? "";
  let allowed = !!t && !!job.reportToken && sameToken(t, job.reportToken);
  if (!allowed) {
    // The homeowner whose roof it is (their own device), for jobs that came through Find a verified roofer
    const me = await findMe(db);
    const cust = me ? db.customers.find((c) => c.id === job.customerId) : undefined;
    // only the call-out photos (from an hour before the crew arrived), and never on a cancelled job
    const photo = job.photos.find((p) => p.key === key)!;
    const arrived = job.callout?.arrivedAt ? Date.parse(job.callout.arrivedAt) : NaN;
    allowed = !!me && !!cust && cust.homeownerId === me.id && job.status !== "cancelled" && Date.parse(photo.at) >= arrived - 3_600_000;
  }
  if (!allowed) {
    const uid = await currentUserId();
    if (!uid && !t) return new Response("Sign in", { status: 401 });
    const user = db.users.find((u) => u.id === uid);
    const org = user && db.orgs.find((o) => o.id === user.orgId);
    allowed = !!org && (org.kind === "platform" || org.id === job.rooferId);
  }
  if (!allowed) return notFound();
  const bytes = await readPhoto(key);
  if (!bytes) return notFound();
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
