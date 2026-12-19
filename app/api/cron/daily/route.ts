import { mutateDbFor } from "@/lib/store";
import { demoMode } from "@/lib/session";
import { DEMO_IDS } from "@/lib/demo";
import { runAutomations } from "@/lib/biz/automate";
import { weatherWatch } from "@/lib/biz/weatherwatch";
import { loadMapWeather, placeOf } from "@/lib/biz/weathermap";
import { deliverQueued } from "@/lib/deliver";
import { deleteCvs } from "@/lib/cv-files";

// Called once a day by Vercel Cron (see vercel.json). Vercel sends "Authorization: Bearer <CRON_SECRET>".
// In the open demo it runs both demos' data (Demo 1 and Demo 2); with DEMO_MODE=off there is only the one real document.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Not allowed", { status: 401 });
  const wx = await loadMapWeather();
  const runs: Record<string, unknown>[] = [];
  for (const demo of demoMode() ? DEMO_IDS : (["2"] as const)) {
    const { cvFiles, ...r } = await mutateDbFor(demo, (db) => runAutomations(db, Date.now()));
    await deleteCvs(cvFiles); // CVs of applications deleted after 180 days
    const warned = await mutateDbFor(demo, (db) => weatherWatch(db, Date.now(), wx.grid, (j) => placeOf(j.town, j.id)));
    runs.push({ demo, ...r, weatherWarnings: warned });
  }
  // Send what the automations just queued (a real company with text / email keys; the demo never sends)
  const delivered = await deliverQueued(200).catch((e) => ({ error: String(e) }));
  return Response.json({ ok: true, runs, delivered });
}
