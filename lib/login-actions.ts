"use server";
// Sign in with a code texted to your mobile. Codes are made and checked here on the server; only a hash is stored.
// Demo: numbers in Ofcom's drama range (07700 900xxx) are never texted, the code shows on screen instead; with no
// text provider set up, every demo code shows on screen. Real use (DEMO_MODE=off) needs Twilio (lib/sms.ts).
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes, randomInt } from "crypto";
import { mutateDb } from "./store";
import { SESSION_COOKIE, demoMode, signSession } from "./session";
import { fail, type Result } from "./act";
import { sendSms, smsEnabled } from "./sms";
import { CODE_TTL_MS, MAX_TRIES, codeHash, codeMatches, liveCode, maskPhone, mayRequest, normalizePhone, pruneCodes, userByPhone } from "./phone-login";

export type CodeResult = { ok: true; masked: string; demoCode?: string } | { ok: false; error: string };

const iso = (t: number) => new Date(t).toISOString();
const isDramaNumber = (p: string) => /^\+447700900\d{3}$/.test(p); // Ofcom's range for TV and drama: never a real phone

/** Step 1: text a 6-digit code to this mobile, if it belongs to someone on a team. */
export async function requestCode(raw: string): Promise<CodeResult> {
  const phone = normalizePhone(raw);
  if (!phone) return { ok: false, error: "Enter a UK mobile number, like 07700 900101." };
  const demo = demoMode(), sms = smsEnabled();
  if (!demo && !sms) return { ok: false, error: "Sign-in by text isn't switched on yet. Ask the system owner." };
  const hdr = await headers();
  const addr = (hdr.get("x-forwarded-for") ?? "").split(",")[0].trim() || hdr.get("x-real-ip") || "unknown";
  const ip = createHash("sha256").update(`rooflink|${addr}`).digest("hex").slice(0, 24);
  const now = Date.now();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const r = await mutateDb((db) => {
    pruneCodes(db, now);
    const limit = mayRequest(db, phone, ip, now);
    if (limit) return { error: limit };
    const u = userByPhone(db, phone);
    const id = randomBytes(9).toString("base64url");
    // An unknown number still counts towards the limits (so the page can't be used to test which numbers exist)
    db.loginCodes.push({ id, phone, userId: u?.id ?? "", hash: u ? codeHash(id, code) : "", createdAt: iso(now), expiresAt: iso(now + CODE_TTL_MS), attempts: 0, ip });
    return { known: !!u };
  });
  if ("error" in r) return { ok: false, error: r.error! };
  const masked = maskPhone(phone);
  if (!r.known) {
    return demo ? { ok: false, error: "That number isn't on any team in this demo. Tap one of the demo numbers below." } : { ok: true, masked }; // real use: same reply either way
  }
  const onScreen = demo && (!sms || isDramaNumber(phone));
  if (!onScreen) {
    try {
      await sendSms(phone, `Your D&G Roof Network sign-in code is ${code}. It expires in 10 minutes. Never share it with anyone.`);
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "We couldn't send the text. Try again." };
    }
  }
  return { ok: true, masked, ...(onScreen ? { demoCode: code } : {}) };
}

/** Step 2: check the code; signs this browser in and opens the person's own side of the app. */
export async function verifyCode(raw: string, entered: string): Promise<Result> {
  const phone = normalizePhone(raw);
  const code = typeof entered === "string" ? entered.replace(/\D/g, "") : "";
  if (!phone) return fail("Enter your mobile number again.");
  if (code.length !== 6) return fail("Enter the 6-digit code from the text.");
  const now = Date.now();
  const r = await mutateDb((db) => {
    const c = liveCode(db, phone, now);
    if (!c) return { error: "That code has expired or was already used. Ask for a new one." };
    c.attempts++;
    if (c.attempts > MAX_TRIES) { c.hash = ""; return { error: "Too many wrong tries. Ask for a new code." }; }
    if (!codeMatches(c, code)) {
      const left = MAX_TRIES - c.attempts;
      if (!left) c.hash = "";
      return { error: left ? `That code doesn't match. ${left} ${left === 1 ? "try" : "tries"} left.` : "That code doesn't match, and that was the last try. Ask for a new code." };
    }
    c.hash = ""; c.expiresAt = iso(now); // used: it can never work again
    const u = db.users.find((x) => x.id === c.userId);
    const org = u && db.orgs.find((o) => o.id === u.orgId);
    if (!u || !org) return { error: "That account no longer exists." };
    return { userId: u.id, home: org.kind === "roofer" ? "/r" : org.kind === "supplier" ? "/s" : "/admin" };
  });
  if ("error" in r) return fail(r.error!);
  (await cookies()).set(SESSION_COOKIE, await signSession(r.userId), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 7 * 86400 });
  redirect(r.home);
}
