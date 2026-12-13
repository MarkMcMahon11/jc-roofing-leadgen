import "server-only";
import { cookies } from "next/headers";
import type { Applicant, Db } from "../types";

export const APPLY_COOKIE = "rl_apply";

/** The applicant linked to this browser (their private key, from the texted link or from applying here), or null. */
export async function findApplicant(db: Db): Promise<Applicant | null> {
  const k = (await cookies()).get(APPLY_COOKIE)?.value ?? "";
  return k ? db.applicants.find((a) => a.key === k) ?? null : null;
}
