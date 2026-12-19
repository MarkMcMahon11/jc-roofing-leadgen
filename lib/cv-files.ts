import "server-only";
// Applicants' CVs. Supabase Storage (private bucket "cv") when the database is configured, otherwise files next to the
// local data. Only ever served through /api/careers/cv/[id], which checks who is asking.
import { promises as fs } from "fs";
import path from "path";
import os from "os";
import { randomBytes } from "crypto";
import type { ApplicantCv } from "./types";

const BUCKET = "cv";
const sbUrl = () => process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
const sbKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_SECRET_KEY?.trim();
const supabaseOn = () => !!(sbUrl() && sbKey());
const dir = () => path.join(process.env.DATA_DIR ?? (process.env.VERCEL ? path.join(os.tmpdir(), "rooflink-data") : path.join(process.cwd(), ".data")), "cv");
const headers = (extra: Record<string, string> = {}) => {
  const k = sbKey()!;
  return { apikey: k, ...(k.startsWith("eyJ") ? { Authorization: `Bearer ${k}` } : {}), ...extra };
};
const KEY = /^cv-[a-z0-9]{8,24}\.(pdf|docx|jpg|png)$/;
const safeKey = (key: string) => {
  if (!KEY.test(key)) throw new Error("Bad CV key");
  return key;
};
/** A new storage key: random, so it can't be guessed and never collides across demos. */
export const newCvKey = (kind: ApplicantCv["kind"]) => `cv-${randomBytes(9).toString("hex")}.${kind}`;

let bucketReady = false;
async function ensureBucket() {
  if (bucketReady) return;
  const r = await fetch(`${sbUrl()}/storage/v1/bucket`, { method: "POST", headers: headers({ "Content-Type": "application/json" }), body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }), signal: AbortSignal.timeout(8000) });
  if (!r.ok && r.status !== 409 && r.status !== 400) throw new Error(`Couldn't prepare CV storage (${r.status})`);
  bucketReady = true;
}

export async function saveCv(key: string, bytes: Uint8Array, type: string) {
  safeKey(key);
  if (supabaseOn()) {
    await ensureBucket();
    const r = await fetch(`${sbUrl()}/storage/v1/object/${BUCKET}/${key}`, { method: "POST", headers: headers({ "Content-Type": type, "x-upsert": "false" }), body: new Uint8Array(bytes), signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`CV upload failed (${r.status})`);
    return;
  }
  await fs.mkdir(dir(), { recursive: true });
  await fs.writeFile(path.join(dir(), key), bytes);
}

export async function readCv(key: string): Promise<Uint8Array | null> {
  safeKey(key);
  if (supabaseOn()) {
    const r = await fetch(`${sbUrl()}/storage/v1/object/${BUCKET}/${key}`, { headers: headers(), cache: "no-store", signal: AbortSignal.timeout(20000) });
    return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
  }
  try { return new Uint8Array(await fs.readFile(path.join(dir(), key))); } catch { return null; }
}

export async function deleteCv(key: string) {
  if (!KEY.test(key)) return; // the demo's sample CVs aren't files
  if (supabaseOn()) {
    await fetch(`${sbUrl()}/storage/v1/object/${BUCKET}/${key}`, { method: "DELETE", headers: headers(), signal: AbortSignal.timeout(8000) }).catch(() => undefined);
    return;
  }
  await fs.unlink(path.join(dir(), key)).catch(() => undefined);
}

/** Remove several (after their applications are deleted). Never throws. */
export async function deleteCvs(keys: string[]) {
  await Promise.all(keys.map((k) => deleteCv(k).catch(() => undefined)));
}
