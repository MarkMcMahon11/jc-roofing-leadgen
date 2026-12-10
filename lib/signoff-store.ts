import "server-only";
// Saves a sign-off's signature (and optional photo) to private storage before the record is written.
import { deletePhoto, savePhoto, stripJpegMeta } from "./photos";
import { checkSignoff, type SignoffRules } from "./signoff";
import type { Signoff } from "./types";

export type Prepared =
  | { ok: true; files: string[]; build: (by: string, at: string) => Signoff }
  | { ok: false; error: string };

/** Check the form, store its images, and hand back a builder for the record (by / at come from the write itself). */
export async function prepareSignoff(prefix: string, input: unknown, rules: SignoffRules): Promise<Prepared> {
  const c = checkSignoff(input, rules);
  if (!c.ok) return c;
  const base = prefix.replace(/[^A-Za-z0-9-]/g, "").slice(0, 60) || "signoff";
  const stamp = Date.now();
  const files: string[] = [];
  let sig: string | undefined;
  let photo: string | undefined;
  try {
    if (c.v.sig) { sig = `${base}-sig-${stamp}.png`; await savePhoto(sig, c.v.sig); files.push(sig); }
    if (c.v.photo) { photo = `${base}-${stamp}.jpg`; await savePhoto(photo, stripJpegMeta(c.v.photo)); files.push(photo); }
  } catch (e) {
    console.error("[signoff]", e);
    await dropFiles(files);
    return { ok: false, error: "Couldn't save the signature. Check signal and try again." };
  }
  const { name, role, from, allGood, note, unsigned } = c.v;
  return {
    ok: true,
    files,
    build: (by, at) => JSON.parse(JSON.stringify({ name, role, from, at, by, allGood, note, sig, photo, unsigned })) as Signoff, // drops empty fields
  };
}

/** Remove images saved for a sign-off whose record then failed to save. */
export async function dropFiles(keys: string[]) {
  await Promise.all(keys.map((k) => deletePhoto(k).catch(() => undefined)));
}
