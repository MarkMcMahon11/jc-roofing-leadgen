import "server-only";
import { cookies } from "next/headers";
import type { Db, Homeowner } from "../types";

/** The homeowner linked to this browser (open demo: a private random key in an httpOnly cookie), or null. */
export async function findMe(db: Db): Promise<Homeowner | null> {
  const k = (await cookies()).get("rl_home")?.value ?? "";
  return k ? db.homeowners.find((h) => h.key === k) ?? null : null;
}
