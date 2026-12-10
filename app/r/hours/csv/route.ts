import { currentUserId } from "@/lib/auth";
import { getDb } from "@/lib/store";
import { myHoursCsv } from "@/lib/biz/hours";
import { csvResponse } from "@/app/api/export/auth";

/** A worker's own hours and pay as a spreadsheet. Only ever their own (the owner can download a worker's from Timesheets). */
export async function GET(req: Request) {
  const uid = await currentUserId();
  if (!uid) return new Response("Sign in", { status: 401 });
  const db = await getDb();
  const user = db.users.find((u) => u.id === uid);
  const org = user && db.orgs.find((o) => o.id === user.orgId);
  if (!user || !org || org.kind !== "roofer") return new Response("Forbidden", { status: 403 });
  const asked = new URL(req.url).searchParams.get("w");
  const workerId = asked && user.role === "owner" ? asked : user.workerId; // pay is the owner's or the worker's own only
  const w = workerId ? db.workers.find((x) => x.id === workerId && x.rooferId === org.id) : undefined;
  if (!w) return new Response("No hours for this account", { status: 404 });
  return csvResponse(myHoursCsv(db, org.id, w.id, Date.now()), `hours-${w.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${new Date().toISOString().slice(0, 10)}.csv`);
}
