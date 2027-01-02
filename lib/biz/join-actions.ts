"use server";
// Joining the network. The public form (/start) has no login: the same spam guards as the careers form (a hidden trap
// box and limits per connection). Approving and declining are for the system owner only, through act().
import { headers } from "next/headers";
import { createHash } from "crypto";
import { revalidatePath } from "next/cache";
import { act, fail, no, type Result } from "../act";
import { mutateDb } from "../store";
import { deliverSoon } from "../deliver";
import { maskPhone } from "../phone-login";
import { approveJoin, askToJoin, declineJoin, JoinForm } from "./join";

export type JoinResult = { ok: true; masked: string } | { ok: false; error: string; field?: string };

/** Public: a roofing company asks to join. */
export async function requestToJoin(raw: unknown): Promise<JoinResult> {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Invalid request." };
  const r0 = raw as Record<string, unknown>;
  if (typeof r0.website === "string" && r0.website.trim()) return { ok: true, masked: "your phone" }; // only bots fill the hidden box: nothing is saved
  const p = JoinForm.safeParse(r0);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form.", field: String(p.error.issues[0]?.path[0] ?? "") };
  if (r0.consent !== true) return { ok: false, error: "Tick the box to say you run this company and agree to us keeping these details.", field: "consent" };
  const hdr = await headers();
  const ip = (hdr.get("x-forwarded-for") ?? "").split(",")[0].trim() || hdr.get("x-real-ip") || "unknown";
  const ipHash = createHash("sha256").update(`rooflink-join|${ip}`).digest("hex").slice(0, 24);
  try {
    const res = await mutateDb((db) => {
      const r = askToJoin(db, p.data, ipHash, Date.now());
      return "error" in r ? r : { ok: true as const };
    });
    if ("error" in res) return { ok: false, error: res.error, field: res.field };
  } catch (e) {
    console.error("[join]", e);
    return { ok: false, error: "Couldn't send that. Check your signal and try again." };
  }
  revalidatePath("/admin", "layout");
  deliverSoon();
  return { ok: true, masked: maskPhone(p.data.phone) };
}

/** System owner: put the company on the network. */
export async function approveRequest(id: string, seenCertificate: boolean): Promise<Result> {
  if (typeof id !== "string" || typeof seenCertificate !== "boolean") return fail("Invalid request.");
  return act((db, me, now) => {
    if (me.org.kind !== "platform") no("Only the system owner can do that.");
    const org = approveJoin(db, id, me.user, Date.parse(now), seenCertificate);
    if ("error" in org) no(org.error);
    return id;
  });
}

/** System owner: say no, with an optional reason that goes in the text. */
export async function declineRequest(id: string, reason: string): Promise<Result> {
  if (typeof id !== "string" || typeof reason !== "string") return fail("Invalid request.");
  return act((db, me, now) => {
    if (me.org.kind !== "platform") no("Only the system owner can do that.");
    const r = declineJoin(db, id, me.user, reason, Date.parse(now));
    if ("error" in r) no(r.error);
    return id;
  });
}

/** A new company's owner hides the "Getting started" list. */
export async function hideSetup(): Promise<Result> {
  return act((_db, me) => {
    if (me.org.kind !== "roofer" || me.user.role !== "owner") no("Only the owner can do that.");
    me.org.setupHidden = true;
  });
}
