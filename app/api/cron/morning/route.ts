import { mutateDbFor } from "@/lib/store";
import { demoMode } from "@/lib/session";
import { DEMO_IDS } from "@/lib/demo";
import { automateCrewDay } from "@/lib/biz/crewday";
import { deliverQueued } from "@/lib/deliver";

// Called by Vercel Cron at 06:00 UTC (see vercel.json): crew get today's and tomorrow's job before they set off, and the
// owner a short briefing. Customers aren't texted this early — chases and reminders go in the 07:00 daily run.
// Vercel sends "Authorization: Bearer <CRON_SECRET>".
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Not allowed", { status: 401 });
  const runs: Record<string, unknown>[] = [];
  for (const demo of demoMode() ? DEMO_IDS : (["2"] as const)) {
    runs.push({ demo, morningTexts: await mutateDbFor(demo, (db) => automateCrewDay(db, Date.now())) });
  }
  const delivered = await deliverQueued(200).catch((e) => ({ error: String(e) }));
  return Response.json({ ok: true, runs, delivered });
}
