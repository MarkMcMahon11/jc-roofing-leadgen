import "server-only";
import { cookies } from "next/headers";
import { demoMode } from "./session";

/**
 * Two demos side by side, each with its own data document, switched on the main page:
 *  1 — Healeys, one roofing company (Cairn Campbell) and one of their customers: the whole chain and nothing else.
 *  2 — the full network in Dumfries & Galloway: 5 suppliers, 20 roofing companies, homeowners and the system owner.
 * With DEMO_MODE=off there is no switch: everything reads and writes the one real document (the Demo 2 one).
 */
export type DemoId = "1" | "2";
export const DEMO_IDS: DemoId[] = ["1", "2"];
export const DEMO_COOKIE = "rl_demo";
export const DEFAULT_DEMO: DemoId = "1";
export const isDemoId = (v: unknown): v is DemoId => v === "1" || v === "2";

export const DEMO_LABEL: Record<DemoId, { name: string; blurb: string }> = {
  "1": { name: "Demo 1", blurb: "Healeys, one roofer, one customer" },
  "2": { name: "Demo 2", blurb: "The whole network: Dumfries & Galloway" },
};

/** The demo this browser is looking at. Outside a request (tests, scripts) it's the default. */
export async function currentDemo(): Promise<DemoId> {
  if (!demoMode()) return "2";
  try {
    const v = (await cookies()).get(DEMO_COOKIE)?.value;
    return isDemoId(v) ? v : DEFAULT_DEMO;
  } catch {
    return DEFAULT_DEMO;
  }
}
