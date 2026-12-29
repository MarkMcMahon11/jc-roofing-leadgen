"use server";
// "See your new roof go on": the customer can keep the home they built in 3D with their enquiry, so the roofer sees
// its shape (type, floors, roof shape, chimney, walls) before the visit. Only the answers are kept: a photo used to
// match the wall colour stays on the customer's phone.
import { cookies } from "next/headers";
import { fail, type Result } from "../act";
import { mutateDb } from "../store";
import { HouseSpec } from "../roof3d";

export async function saveHouse(token: string, raw: unknown): Promise<Result> {
  if (typeof token !== "string" || !token || token.length > 64) return fail("Invalid request.");
  const p = HouseSpec.safeParse(raw);
  if (!p.success) return fail("Invalid request.");
  const k = (await cookies()).get("rl_home")?.value ?? "";
  const err = await mutateDb((db): string => {
    const req = db.serviceRequests.find((x) => x.token === token);
    const h = k ? db.homeowners.find((x) => x.key === k) : undefined;
    if (!req || !h || req.homeownerId !== h.id) return "Only the person who sent this enquiry can change it.";
    if (req.status === "cancelled" || req.status === "expired") return "This enquiry is closed.";
    req.house = p.data;
    return "";
  });
  return err ? fail(err) : { ok: true };
}
