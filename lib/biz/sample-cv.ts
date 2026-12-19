// Demo only: a one-page CV for the made-up people on the network feed, drawn from what they filled in, so roofing
// companies can see what opening a CV looks like. Clearly marked as a sample. Real applicants upload their own.
// A plain PDF written by hand (two built-in fonts, no images), so no PDF library is needed.
import type { Applicant } from "../types";
import { AGES, EXPERIENCE, HOURS, ROLES, SKILLS, START, TICKETS } from "./recruit-labels";

type Line = { text: string; size: number; bold?: boolean; gap?: number; color?: [number, number, number] };

/** Only characters the built-in PDF fonts can show (Windows Latin-1), with the usual typographic ones swapped. */
const plain = (s: string) =>
  s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...").replace(/[^\x20-\x7e\xa3\xb7]/g, "");
const esc = (s: string) => plain(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of plain(text).split(/\s+/).filter(Boolean)) {
    if (cur && (cur + " " + w).length > width) { out.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) out.push(cur);
  return out;
}

/** The lines of the CV, top to bottom (kept separate so tests can read the words). */
export function sampleCvLines(a: Pick<Applicant, "name" | "town" | "ageBand" | "role" | "experience" | "skills" | "tickets" | "hours" | "start" | "travel" | "about">): Line[] {
  const head = (t: string): Line => ({ text: t.toUpperCase(), size: 9.5, bold: true, gap: 22, color: [0.06, 0.36, 0.3] });
  const body = (t: string, gap = 15): Line => ({ text: t, size: 10.5, gap });
  const list = (xs: string[]) => (xs.length ? xs.join(", ") : "None yet");
  return [
    { text: a.name, size: 22, bold: true, gap: 0 },
    body(`${a.town} · Age ${AGES[a.ageBand]}`, 20),
    body("Contact: message me through the D&G Roof Network", 15),
    head("Looking for"),
    body(`${ROLES[a.role]} · ${HOURS[a.hours]} · ${START[a.start]} · Will travel up to ${a.travel} miles`),
    head("Roofing experience"),
    body(EXPERIENCE[a.experience]),
    head("What I've done"),
    ...wrap(list(a.skills.map((s) => SKILLS[s as keyof typeof SKILLS] ?? s)), 92).map((t, i) => body(t, i ? 14 : 15)),
    head("Cards, tickets and transport"),
    ...wrap(list(a.tickets.map((t) => TICKETS[t as keyof typeof TICKETS] ?? t)), 92).map((t, i) => body(t, i ? 14 : 15)),
    head("About me"),
    ...wrap(a.about, 92).map((t, i) => body(t, i ? 14 : 15)),
  ];
}

/** A one-page A4 PDF of the sample CV. */
export function sampleCvPdf(a: Parameters<typeof sampleCvLines>[0]): Uint8Array {
  const ops: string[] = [
    // a dark band across the top saying what this is
    "0.09 0.125 0.17 rg 0 800 595 42 re f",
    "BT /F2 9 Tf 1 1 1 rg 1 0 0 1 56 817 Tm (SAMPLE CV  ·  made up for the D&G Roof Network demo) Tj ET",
  ];
  let y = 760;
  for (const l of sampleCvLines(a)) {
    y -= l.gap ?? 15;
    const [r, g, b] = l.color ?? [0.09, 0.125, 0.17];
    ops.push(`BT /${l.bold ? "F2" : "F1"} ${l.size} Tf ${r} ${g} ${b} rg 1 0 0 1 56 ${y} Tm (${esc(l.text)}) Tj ET`);
  }
  ops.push("BT /F1 8.5 Tf 0.35 0.38 0.43 rg 1 0 0 1 56 40 Tm (A sample for the demo. People who apply for real upload their own CV.) Tj ET");
  const stream = ops.join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const at: number[] = [];
  objs.forEach((o, i) => { at.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(pdf, (c) => c.charCodeAt(0) & 0xff); // Latin-1: one byte per character, so the offsets hold
}
