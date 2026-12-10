// Sign-offs (pure: no I/O): someone signing to say they received goods or are happy with finished work.
// One set of rules for every hand-over: van delivery, counter collection, the roofer's "we've received it",
// lorries booked in at the yard, and the homeowner signing a finished job off.
import type { Signoff } from "./types";

/** What the sign-off form sends. Images are base64 without the "data:" prefix. */
export type SignoffInput = {
  name: string;
  role?: string;
  from?: string;
  allGood: boolean;
  note?: string;
  sig?: string; // PNG
  photo?: string; // JPEG
  unsigned?: string; // why nobody could sign (only where allowed)
};

export type SignoffRules = {
  allowUnsigned?: boolean; // e.g. the van arrived and nobody was on site
  unsignedNeedsPhoto?: boolean; // proof of where it was left
  photo?: "optional" | "none";
  nobodyName?: string; // name to record when nobody signed
};

export type CheckedSignoff = Omit<SignoffInput, "sig" | "photo"> & { sig?: Buffer; photo?: Buffer };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isPng = (b: Buffer) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
const isJpeg = (b: Buffer) => b.length > 2 && b[0] === 0xff && b[1] === 0xd8;
const b64 = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9+/=\s]+$/.test(v) ? Buffer.from(v, "base64") : null);

/** Check a sign-off; returns the clean values or a message to show the person. */
export function checkSignoff(input: unknown, rules: SignoffRules = {}): { ok: true; v: CheckedSignoff } | { ok: false; error: string } {
  if (!input || typeof input !== "object") return { ok: false, error: "Invalid request." };
  const i = input as Record<string, unknown>;
  if (typeof i.allGood !== "boolean") return { ok: false, error: "Say whether everything's there and OK." };
  const unsigned = rules.allowUnsigned ? text(i.unsigned, 200) : "";
  const name = text(i.name, 80) || (unsigned ? rules.nobodyName ?? "Nobody on site" : "");
  if (name.length < 2) return { ok: false, error: "Enter the name of the person signing." };
  const note = text(i.note, 400);
  if (!i.allGood && note.length < 3) return { ok: false, error: "Say what's wrong or missing." };
  if (rules.allowUnsigned && typeof i.unsigned === "string" && i.unsigned.trim() && unsigned.length < 3) return { ok: false, error: "Say why nobody signed and where it was left." };

  let photo: Buffer | undefined;
  if (i.photo && rules.photo !== "none") {
    const b = b64(i.photo);
    if (!b || !isJpeg(b) || b.length < 1000 || b.length > 2_500_000) return { ok: false, error: "That photo didn't come through. Take it again." };
    photo = b;
  }
  let sig: Buffer | undefined;
  if (unsigned) {
    if (rules.unsignedNeedsPhoto && !photo) return { ok: false, error: "Nobody signed, so take a photo of where it was left." };
  } else {
    if (!i.sig) return { ok: false, error: "Get a signature first." };
    const b = b64(i.sig);
    if (!b || !isPng(b) || b.length < 200 || b.length > 400_000) return { ok: false, error: "The signature didn't come through. Ask them to sign again." };
    sig = b;
  }
  return {
    ok: true,
    v: { name, role: text(i.role, 80) || undefined, from: text(i.from, 80) || undefined, allGood: i.allGood, note: note || undefined, unsigned: unsigned || undefined, sig, photo },
  };
}

const HM = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

/** "signed for by Gary (Site foreman) at 10:42" / "not signed — nobody on site: left by the gate" */
export function signoffLine(s: Pick<Signoff, "name" | "role" | "at" | "sig" | "unsigned" | "allGood" | "note">, verb = "signed for"): string {
  const t = HM.format(new Date(s.at));
  const head = s.unsigned ? `not signed — ${s.unsigned}` : `${verb} by ${s.name}${s.role ? ` (${s.role})` : ""} at ${t}`;
  return s.allGood ? head : `${head} · problem: ${s.note ?? "reported"}`;
}

export type RecordKind = "delivery" | "collection" | "goods_in" | "job";
export const RECORD_LABEL: Record<RecordKind, string> = { delivery: "Delivery note", collection: "Collection note", goods_in: "Goods received", job: "Job sign-off" };
const PREFIX: Record<RecordKind, string> = { delivery: "DN", collection: "CN", goods_in: "GRN", job: "SO" };
/** Document number shown on the record, e.g. DN-HR-1053. */
export const docNo = (kind: RecordKind, id: string) => `${PREFIX[kind]}-${id}`;
