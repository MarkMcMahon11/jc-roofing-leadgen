import { mutateDb } from "@/lib/store";
import { runAutomations } from "@/lib/biz/automate";
import { weatherWatch } from "@/lib/biz/weatherwatch";
import { loadMapWeather, placeOf } from "@/lib/biz/weathermap";

// Called once a day by Vercel Cron (see vercel.json). Vercel sends "Authorization: Bearer <CRON_SECRET>".
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Not allowed", { status: 401 });
  const r = await mutateDb((db) => runAutomations(db, Date.now()));
  const wx = await loadMapWeather();
  const warned = await mutateDb((db) => weatherWatch(db, Date.now(), wx.grid, (j) => placeOf(j.town, j.id)));
  return Response.json({ ok: true, ...r, weatherWarnings: warned });
}
