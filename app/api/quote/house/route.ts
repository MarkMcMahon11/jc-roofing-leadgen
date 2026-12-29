// "See your new roof go on": keeps the home the customer built in 3D with their enquiry (so the office sees its shape
// before the inspection), and, if they measured their house, works the new-roof price out again here from the
// company's own rates (never from the browser). Like booking and photos, the enquiry's id is the customer's key.
import { getSettings, updateLeads } from "@/lib/store";
import { HouseSpec } from "@/lib/roof3d";
import { repriceFromHouse } from "@/lib/roof3d-price";
import { bad, isObj, readJson } from "@/lib/http";
import { clientIp, limited } from "@/lib/limits";

export async function POST(req: Request) {
  if (limited(`house:ip:${clientIp(req)}`, 30, 10 * 60_000)) return bad("Too many changes. Please try again in a few minutes.", 429);
  const body = await readJson(req, 4_000);
  if (!body.ok) return body.res;
  const b = body.data;
  if (!isObj(b) || typeof b.leadId !== "string" || !b.leadId || b.leadId.length > 80) return bad("Invalid request");
  const house = HouseSpec.safeParse(b.house);
  if (!house.success) return bad("Invalid request");
  const s = await getSettings();
  try {
    const out = await updateLeads((leads) => {
      const lead = leads.find((l) => l.id === b.leadId);
      if (!lead || lead.score === "not-a-fit") return null;
      lead.house = house.data;
      const next = repriceFromHouse(lead, house.data, s);
      if (!next) return { changed: false as const };
      lead.priceBefore ??= { low: lead.low, high: lead.high, roofAreaM2: lead.roofAreaM2 };
      Object.assign(lead, next);
      return { changed: true as const, ...next };
    });
    if (!out) return bad("Not found", 404);
    return Response.json({ ok: true, ...out });
  } catch (e) {
    console.error("[house] could not save:", (e as Error).message);
    return bad("We couldn't save that just now. Please try again in a moment.", 503);
  }
}
