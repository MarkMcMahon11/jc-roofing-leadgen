"use server";
// Save / remove a company's logo (roofer owner or supplier manager). The browser's logo assistant has already cleaned,
// trimmed and re-drawn it as a small PNG; here we only accept that safe shape (no SVG, no scripts, size-capped).
import { act, fail, no, type Result } from "../act";
import type { CompanyLogo } from "../types";

const MAX_CHARS = 400_000; // ~300 KB PNG as base64 — the assistant's output is far smaller

export async function saveLogo(src: string, aspect: number, plate: CompanyLogo["plate"], scale: number): Promise<Result> {
  if (typeof src !== "string" || !src.startsWith("data:image/png;base64,") || src.length > MAX_CHARS) return fail("That logo didn't come through — try another file.");
  const bytes = Buffer.from(src.slice("data:image/png;base64,".length), "base64");
  if (bytes.length < 60 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return fail("That logo didn't come through — try another file.");
  if (!(aspect > 0.2 && aspect < 8) || !["none", "light", "dark"].includes(plate) || !(scale >= 0.6 && scale <= 1.4)) return fail("Invalid settings.");
  return act((db, { user, org }, now) => {
    if (!((org.kind === "roofer" && user.role === "owner") || (org.kind === "supplier" && user.role === "manager"))) no("Only the owner can change the company logo.");
    const o = db.orgs.find((x) => x.id === org.id) ?? no("Company not found.");
    o.logo = { src, aspect: Math.round(aspect * 1000) / 1000, plate, scale: Math.round(scale * 100) / 100, updatedAt: now, by: user.id };
  });
}

export async function removeLogo(): Promise<Result> {
  return act((db, { user, org }) => {
    if (!((org.kind === "roofer" && user.role === "owner") || (org.kind === "supplier" && user.role === "manager"))) no("Only the owner can change the company logo.");
    const o = db.orgs.find((x) => x.id === org.id) ?? no("Company not found.");
    o.logo = undefined;
  });
}
