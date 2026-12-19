// Applicants' CVs: what we accept and how we describe it. Pure (no I/O), so the apply form, the server and tests share it.
// The file itself is kept in private storage (lib/cv-files.ts) and only ever served through /api/careers/cv/[id].
import type { ApplicantCv } from "../types";

/** Biggest CV we take: a CV is usually well under 1 MB; this leaves room for a scanned PDF. Photos are shrunk first. */
export const CV_MAX = 3 * 1024 * 1024;
/** For the file picker: PDF, Word (.docx) or a photo of a paper CV. */
export const CV_ACCEPT = ".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*";
export const CV_TYPE: Record<ApplicantCv["kind"], string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpg: "image/jpeg",
  png: "image/png",
};
const KIND_LABEL: Record<ApplicantCv["kind"], string> = { pdf: "PDF", docx: "Word document", jpg: "Photo", png: "Photo" };

const starts = (b: Uint8Array, sig: number[]) => sig.every((x, i) => b[i] === x);
/** Does the file contain this text anywhere? (Zip entry names are stored as plain text.) */
function contains(b: Uint8Array, text: string) {
  const t = Array.from(text, (c) => c.charCodeAt(0));
  outer: for (let i = 0; i + t.length <= b.length; i++) {
    for (let j = 0; j < t.length; j++) if (b[i + j] !== t[j]) continue outer;
    return true;
  }
  return false;
}

/** What the file really is, from its first bytes (never from its name or the browser's say-so). */
export function sniffCv(b: Uint8Array): ApplicantCv["kind"] | "macro" | "doc" | null {
  if (starts(b, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "pdf"; // %PDF-
  if (starts(b, [0xff, 0xd8, 0xff])) return "jpg";
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (starts(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return "doc"; // old Word (.doc)
  if (starts(b, [0x50, 0x4b, 0x03, 0x04]) && contains(b, "word/")) return contains(b, "vbaProject") ? "macro" : "docx";
  return null;
}

export type CvCheck = { ok: true; kind: ApplicantCv["kind"]; name: string } | { ok: false; error: string };

/** Check an uploaded CV: size and real file type. `name` is the file name from their phone, tidied for showing. */
export function checkCv(b: Uint8Array, name: string): CvCheck {
  if (!b.length) return { ok: false, error: "That file is empty. Pick your CV again." };
  if (b.length > CV_MAX) return { ok: false, error: "That file is too big (over 3 MB). Save it as a PDF, or take a photo of it instead." };
  const kind = sniffCv(b);
  if (kind === "doc") return { ok: false, error: "That's an old Word file (.doc). Save it as .docx or PDF and try again." };
  if (kind === "macro") return { ok: false, error: "That Word file has macros in it. Save it as a normal .docx or PDF and try again." };
  if (!kind) return { ok: false, error: "Upload your CV as a PDF, a Word document (.docx) or a photo." };
  return { ok: true, kind, name: tidyName(name, kind) };
}

/** A safe file name to show and download with: letters, numbers, spaces and a few marks, with the right ending. */
export function tidyName(name: string, kind: ApplicantCv["kind"]) {
  const base = name.replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/[^A-Za-z0-9 ._()-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "CV";
  return `${base}.${kind}`;
}

const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
/** "PDF · 240 KB" */
export const cvLabel = (cv: Pick<ApplicantCv, "kind" | "size">) => `${KIND_LABEL[cv.kind]} · ${size(cv.size)}`;
/** Open in the browser (PDF, photos) or download (Word). */
export const cvInline = (kind: ApplicantCv["kind"]) => kind !== "docx";
