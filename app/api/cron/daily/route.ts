import { mutateDb } from "@/lib/store";
import { runAutomations } from "@/lib/biz/automate";

// Called once a day by Vercel Cron (see vercel.json). Vercel sends "Authorization: Bearer <CRON_SECRET>".
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Not allowed", { status: 401 });
  const r = await mutateDb((db) => runAutomations(db, Date.now()));
  return Response.json({ ok: true, ...r });
}
