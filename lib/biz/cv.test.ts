import { describe, expect, it } from "vitest";
import { checkCv, cvInline, cvLabel, sniffCv, tidyName } from "./cv";
import { sampleCvLines, sampleCvPdf } from "./sample-cv";

const bytes = (...parts: (number[] | string)[]) =>
  Uint8Array.from(parts.flatMap((p) => (typeof p === "string" ? Array.from(p, (c) => c.charCodeAt(0)) : p)));
const PDF = bytes("%PDF-1.7\n%...");
const JPG = bytes([0xff, 0xd8, 0xff, 0xe0], "JFIF");
const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "IHDR");
const DOCX = bytes([0x50, 0x4b, 0x03, 0x04], "....[Content_Types].xml....word/document.xml");
const DOCM = bytes([0x50, 0x4b, 0x03, 0x04], "....word/document.xml....word/vbaProject.bin");
const OLD_DOC = bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const ZIP = bytes([0x50, 0x4b, 0x03, 0x04], "....photos/one.jpg");

describe("what a CV file really is", () => {
  it("goes by the contents, not the name", () => {
    expect([PDF, JPG, PNG, DOCX].map(sniffCv)).toEqual(["pdf", "jpg", "png", "docx"]);
    expect(sniffCv(DOCM)).toBe("macro");
    expect(sniffCv(OLD_DOC)).toBe("doc");
    expect(sniffCv(ZIP)).toBeNull(); // a zip that isn't a Word file
    expect(sniffCv(bytes("<html><script>alert(1)</script>"))).toBeNull();
    expect(sniffCv(bytes("MZ\x90\x00"))).toBeNull(); // a program
  });

  it("accepts PDFs, Word and photos, and explains everything else in plain words", () => {
    expect(checkCv(PDF, "My CV.pdf")).toEqual({ ok: true, kind: "pdf", name: "My CV.pdf" });
    expect(checkCv(JPG, "IMG_2041.HEIC")).toEqual({ ok: true, kind: "jpg", name: "IMG_2041.jpg" });
    expect(checkCv(new Uint8Array(), "cv.pdf")).toMatchObject({ ok: false, error: expect.stringContaining("empty") });
    expect(checkCv(OLD_DOC, "cv.doc")).toMatchObject({ ok: false, error: expect.stringContaining(".doc") });
    expect(checkCv(DOCM, "cv.docx")).toMatchObject({ ok: false, error: expect.stringContaining("macros") });
    expect(checkCv(bytes("hello"), "cv.pdf")).toMatchObject({ ok: false, error: expect.stringContaining("PDF") }); // renamed text file
    const big = new Uint8Array(3 * 1024 * 1024 + 1); big.set(PDF);
    expect(checkCv(big, "cv.pdf")).toMatchObject({ ok: false, error: expect.stringContaining("too big") });
  });

  it("tidies names and describes files", () => {
    expect(tidyName("../../etc/passwd", "pdf")).toBe(".. .. etc passwd.pdf");
    expect(tidyName("<script>.pdf", "pdf")).toBe("script.pdf");
    expect(tidyName("", "docx")).toBe("CV.docx");
    expect(tidyName("x".repeat(200), "pdf")).toHaveLength(64);
    expect(cvLabel({ kind: "pdf", size: 240 * 1024 })).toBe("PDF · 240 KB");
    expect(cvLabel({ kind: "jpg", size: 1.5 * 1024 * 1024 })).toBe("Photo · 1.5 MB");
    expect(cvInline("pdf")).toBe(true);
    expect(cvInline("docx")).toBe(false); // Word downloads rather than opening in the browser
  });
});

describe("the demo's sample CV", () => {
  const ryan = {
    name: "Ryan Murray", town: "Dumfries", ageBand: "16-17", role: "apprentice", experience: "none", skills: ["labouring"], tickets: [],
    hours: "full", start: "now", travel: 20, about: "Left school in the summer and want to learn a proper trade. Not scared of heights (or bad weather).",
  } as const;

  it("is built from what they filled in, with no contact details", () => {
    const text = sampleCvLines({ ...ryan, skills: [...ryan.skills], tickets: [] }).map((l) => l.text).join("\n");
    expect(text).toContain("Ryan Murray");
    expect(text).toContain("Dumfries");
    expect(text).toContain("None yet"); // no tickets
    expect(text).toContain("message me through the D&G Roof Network");
    expect(text).not.toMatch(/07\d{3}/);
  });

  it("is a valid one-page PDF marked as a sample, with a correct cross-reference table", () => {
    const pdf = sampleCvPdf({ ...ryan, skills: [...ryan.skills], tickets: [] });
    const s = Array.from(pdf, (b) => String.fromCharCode(b)).join("");
    expect(s.startsWith("%PDF-1.4")).toBe(true);
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(s).toContain("SAMPLE CV");
    expect(s).toContain("\\(or"); // brackets escaped (the line wraps in between)
    expect(s).toContain("weather\\)");
    expect(sniffCv(pdf)).toBe("pdf");
    // every object starts exactly where the xref table says
    const offsets = [...s.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(offsets).toHaveLength(6);
    offsets.forEach((o, i) => expect(s.slice(o, o + 8)).toBe(`${i + 1} 0 obj\n`));
    const startxref = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(startxref, startxref + 4)).toBe("xref");
    // the stream length matches
    const len = Number(/\/Length (\d+)/.exec(s)![1]);
    const start = s.indexOf("stream\n") + 7;
    expect(s.slice(start + len, start + len + 10)).toBe("\nendstream");
  });
});
