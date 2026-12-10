import "server-only";
// Proof-of-delivery photos and sign-off signatures. Supabase Storage (private bucket "pod") when the database is configured, otherwise files
// next to the local data. Photos are only ever served through /api/pod/[orderId], which checks who is asking.
import { promises as fs } from "fs";
import path from "path";
import os from "os";

const BUCKET = "pod";
const sbUrl = () => process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
// Server-only key: SUPABASE_SERVICE_ROLE_KEY (set by hand) or SUPABASE_SECRET_KEY (set by the Vercel Marketplace Supabase integration)
const sbKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_SECRET_KEY?.trim();
const supabaseOn = () => !!(sbUrl() && sbKey());
const dir = () => path.join(process.env.DATA_DIR ?? (process.env.VERCEL ? path.join(os.tmpdir(), "rooflink-data") : path.join(process.cwd(), ".data")), "pod");
const headers = (extra: Record<string, string> = {}) => {
  const k = sbKey()!;
  return { apikey: k, ...(k.startsWith("eyJ") ? { Authorization: `Bearer ${k}` } : {}), ...extra };
};
const safeKey = (key: string) => {
  if (!/^[A-Za-z0-9-]+\.(jpg|png)$/.test(key)) throw new Error("Bad photo key");
  return key;
};
/** Content type for a stored key: signatures are PNG, photos JPEG. */
export const photoType = (key: string) => (key.endsWith(".png") ? "image/png" : "image/jpeg");

let bucketReady = false;
async function ensureBucket() {
  if (bucketReady) return;
  const r = await fetch(`${sbUrl()}/storage/v1/bucket`, { method: "POST", headers: headers({ "Content-Type": "application/json" }), body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }), signal: AbortSignal.timeout(8000) });
  if (!r.ok && r.status !== 409 && r.status !== 400) throw new Error(`Couldn't prepare photo storage (${r.status})`);
  bucketReady = true;
}

export async function savePhoto(key: string, bytes: Buffer) {
  safeKey(key);
  if (supabaseOn()) {
    await ensureBucket();
    const r = await fetch(`${sbUrl()}/storage/v1/object/${BUCKET}/${key}`, { method: "POST", headers: headers({ "Content-Type": photoType(key), "x-upsert": "false" }), body: new Uint8Array(bytes), signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`Photo upload failed (${r.status})`);
    return;
  }
  await fs.mkdir(dir(), { recursive: true });
  await fs.writeFile(path.join(dir(), key), bytes);
}

export async function readPhoto(key: string): Promise<Buffer | null> {
  safeKey(key);
  if (supabaseOn()) {
    const r = await fetch(`${sbUrl()}/storage/v1/object/${BUCKET}/${key}`, { headers: headers(), cache: "no-store", signal: AbortSignal.timeout(15000) });
    return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
  }
  try { return await fs.readFile(path.join(dir(), key)); } catch { return null; }
}

export async function deletePhoto(key: string) {
  safeKey(key);
  if (supabaseOn()) {
    await fetch(`${sbUrl()}/storage/v1/object/${BUCKET}/${key}`, { method: "DELETE", headers: headers(), signal: AbortSignal.timeout(8000) }).catch(() => undefined);
    return;
  }
  await fs.unlink(path.join(dir(), key)).catch(() => undefined);
}

/**
 * Remove hidden metadata from a JPEG (EXIF incl. GPS location, XMP, Photoshop/IPTC, comments) — keeps the picture.
 * Walks the segments before the image data and drops APP1–APP13 and COM; returns the original if it can't be parsed.
 */
export function stripJpegMeta(b: Buffer): Buffer {
  if (b[0] !== 0xff || b[1] !== 0xd8) return b;
  const keep: Buffer[] = [b.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return b;
    const marker = b[i + 1];
    if (marker === 0xda) { keep.push(b.subarray(i)); return Buffer.concat(keep); } // start of image data: copy the rest
    const len = b.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > b.length) return b;
    const drop = (marker >= 0xe1 && marker <= 0xed) || marker === 0xfe;
    if (!drop) keep.push(b.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return b;
}
