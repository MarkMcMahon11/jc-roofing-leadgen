// Sign in with a code texted to your mobile. Pure helpers (the actions are in lib/login-actions.ts).
// Codes are 6 digits, live 10 minutes, allow 5 tries; only a hash of each code is ever stored.
import { createHash, timingSafeEqual } from "crypto";
import type { Db, LoginCode } from "./types";

export const CODE_TTL_MS = 10 * 60_000;
export const MAX_TRIES = 5;
export const MAX_CODES_PER_PHONE = 3; // per 15 minutes
export const MAX_CODES_PER_IP = 10; // per hour

/** A UK mobile in one form (+447…), from what people type: "07700 900101", "+44 7700 900101", "447700900101". */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const d = raw.replace(/[\s().-]/g, "");
  const n = /^07\d{9}$/.test(d) ? `+44${d.slice(1)}` : /^447\d{9}$/.test(d) ? `+${d}` : /^\+447\d{9}$/.test(d) ? d : /^00447\d{9}$/.test(d) ? `+${d.slice(2)}` : null;
  return n;
}

/** "+447700900101" → "07700 900101" (how people write it here). */
export const ukDisplay = (p: string) => (/^\+447\d{9}$/.test(p) ? `0${p.slice(3, 7)} ${p.slice(7)}` : p);
/** "+447700900101" → "07••• •••101": enough to recognise your own number, not to read someone else's. */
export const maskPhone = (p: string) => (/^\+447\d{9}$/.test(p) ? `07••• •••${p.slice(-3)}` : "your phone");

const pepper = () => process.env.SESSION_SECRET?.trim() || "rooflink-local-dev-secret-not-for-deploys";
export const codeHash = (id: string, code: string) => createHash("sha256").update(`${id}|${code}|${pepper()}`).digest("hex");
export function codeMatches(c: Pick<LoginCode, "id" | "hash">, code: string) {
  if (!/^\d{6}$/.test(code)) return false;
  const a = Buffer.from(codeHash(c.id, code), "hex"), b = Buffer.from(c.hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Forget codes over an hour old. Used and expired ones stay until then: the limits below count them. */
export const pruneCodes = (db: Db, now: number) => { db.loginCodes = db.loginCodes.filter((c) => now - Date.parse(c.createdAt) < 60 * 60_000); };
/** The code to check for this number: its newest one that hasn't expired or been used. */
export const liveCode = (db: Db, phone: string, now: number) => db.loginCodes.filter((c) => c.phone === phone && c.hash && Date.parse(c.expiresAt) > now).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

/** Whether another code may be sent now: per number and per connection. */
export function mayRequest(db: Db, phone: string, ip: string, now: number): string | null {
  if (db.loginCodes.filter((c) => c.phone === phone && now - Date.parse(c.createdAt) < 15 * 60_000).length >= MAX_CODES_PER_PHONE) return "We've sent a few codes to that number already. Please wait 15 minutes and try again.";
  if (ip && db.loginCodes.filter((c) => c.ip === ip && now - Date.parse(c.createdAt) < 60 * 60_000).length >= MAX_CODES_PER_IP) return "Too many codes from here. Please wait an hour and try again.";
  return null;
}

/** The account a mobile number signs in to: someone at a company (one account per number). */
export const userByPhone = (db: Db, phone: string) => db.users.find((u) => u.phone === phone && db.orgs.some((o) => o.id === u.orgId));
