"use server";
// "See your new roof go on": the customer can keep the home they built in 3D with their enquiry, so the roofer sees
// its shape (type, floors, roof shape, chimney, walls) before the visit. Only the answers are kept: a photo used to
// match the wall colour stays on the customer's phone. If they measured their house, the instant price is worked out
// again here from the roofer's own rates (never from the browser), until the roofer sends a proper quote.
import { cookies } from "next/headers";
import { notify } from "../act";
import { mutateDb } from "../store";
import { pageOf } from "../quotepage";
import { HouseSpec } from "../roof3d";
import { repriceFromHouse } from "./roof3d-price";
import type { PageEstimate } from "../types";

export type SaveHouseResult = { ok: true; estimate?: PageEstimate } | { ok: false; error: string };
const gbp = (n: number) => `£${n.toLocaleString("en-GB")}`;
const MEASURE = /^(Roof measured from the house's walls|Measurements taken off)/;

export async function saveHouse(token: string, raw: unknown): Promise<SaveHouseResult> {
  if (typeof token !== "string" || !token || token.length > 64) return { ok: false, error: "Invalid request." };
  const p = HouseSpec.safeParse(raw);
  if (!p.success) return { ok: false, error: "Invalid request." };
  const k = (await cookies()).get("rl_home")?.value ?? "";
  const r = await mutateDb((db): { error: string } | { estimate?: PageEstimate } => {
    const req = db.serviceRequests.find((x) => x.token === token);
    const h = k ? db.homeowners.find((x) => x.key === k) : undefined;
    if (!req || !h || req.homeownerId !== h.id) return { error: "Only the person who sent this enquiry can change it." };
    if (req.status === "cancelled" || req.status === "expired") return { error: "This enquiry is closed." };
    req.house = p.data;
    const e = req.estimate, offer = req.offers[0];
    const org = offer ? db.orgs.find((o) => o.id === offer.rooferId && o.kind === "roofer") : undefined;
    if (!e || req.source !== "page" || !org || offer.quote) return {}; // once the roofer has sent a quote, that's the price
    const next = repriceFromHouse(e, p.data, pageOf(org));
    if (!next) return {};
    req.estimate = next;
    const at = new Date().toISOString();
    const price = `${gbp(next.low!)} – ${gbp(next.high!)}`;
    const text = next.sizedBy ? `Roof measured from the house's walls: about ${next.roofM2} m². Instant price now ${price}` : `Measurements taken off: back to a typical size, about ${next.roofM2} m². Instant price now ${price}`;
    // Changing the numbers a few times in a row updates one line (and tells the roofer once)
    const last = req.timeline.at(-1);
    if (last && MEASURE.test(last.text) && Date.parse(at) - Date.parse(last.at) < 600_000) Object.assign(last, { at, text });
    else {
      req.timeline.push({ at, text });
      notify(db, org.id, `${h.name.split(" ")[0]} ${next.sizedBy ? "measured their house" : "took their measurements off"} on your quote page: roof about ${next.roofM2} m² (was about ${e.roofM2} m²). Their instant price is now ${price}.`, "/r/enquiries", "info", ["owner", "office"]);
    }
    return { estimate: next };
  });
  return "error" in r ? { ok: false, error: r.error } : { ok: true, ...r };
}
