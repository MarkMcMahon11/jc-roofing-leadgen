// Signed session cookie holding the signed-in user id (HMAC-SHA256 via Web Crypto).
// Demo: anyone can pick a role on the home page. Before real use, set DEMO_MODE=off (closes the role picker) and give each person a login.
export const demoMode = () => process.env.DEMO_MODE !== "off";
export const SESSION_COOKIE = "rl_session";
const enc = new TextEncoder();

function secret(): string {
  const s = process.env.SESSION_SECRET?.trim();
  if (s && s.length >= 32) return s;
  // Deployed servers must have their own private secret; the fallback is for local development and tests only.
  if (process.env.NODE_ENV === "production" || process.env.VERCEL) throw new Error("SESSION_SECRET (32+ characters) must be set");
  return "rooflink-local-dev-secret-not-for-deploys";
}

const b64url = (a: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function hmac(data: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", k, enc.encode(data)));
}

export async function signSession(userId: string, days = 7) {
  const body = `${userId}.${Date.now() + days * 86_400_000}`;
  return `${body}.${await hmac(body)}`;
}

export async function verifySession(token?: string | null): Promise<string | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [uid, exp, sig] = parts;
  const expect = await hmac(`${uid}.${exp}`);
  if (sig.length !== expect.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expect.charCodeAt(i);
  if (diff !== 0 || !(Number(exp) > Date.now())) return null;
  return uid;
}
