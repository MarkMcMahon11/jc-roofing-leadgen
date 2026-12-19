"use server";
// Recruitment writes. Applicants have no login: their browser holds a private key ("rl_apply" cookie), which is also
// in the private link we text them. Roofing companies go through act() (signed in, owner or office).
import { cookies, headers } from "next/headers";
import { createHash, randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { act, fail, no, nextId, UserError, type Result } from "../act";
import { mutateDb } from "../store";
import { deliverSoon } from "../deliver";
import { canManage } from "./common";
import {
  announce, ApplicationForm, knownTown, markHired, OPEN_DAYS, RECRUIT_CONSENT_VERSION, removeApplicants, setStage, STAGES,
  tellApplicant, type Stage,
} from "./recruit";
import type { Applicant, ApplicantCv, Db } from "../types";
import { checkCv, CV_MAX, CV_TYPE } from "./cv";
import { deleteCv, deleteCvs, newCvKey, saveCv } from "../cv-files";
import { stripJpegMeta } from "../photos";

const COOKIE = "rl_apply";
const DAY = 86_400_000;
const cookieOpts = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86400 };
const digits = (p: string) => p.replace(/\D/g, "").slice(-10);
const firstError = (e: { issues: { message: string; path: PropertyKey[] }[] }) => ({ error: e.issues[0]?.message ?? "Check the form.", field: String(e.issues[0]?.path[0] ?? "") });

export type ApplyResult = { ok: true } | { ok: false; error: string; field?: string };

type Upload = { ok: true; bytes: Uint8Array; kind: ApplicantCv["kind"]; name: string } | { ok: false; error: string };
/** The CV from the form: checked by its real contents; photos lose their hidden details (location, phone model). */
async function readCvUpload(f: FormDataEntryValue | null): Promise<Upload> {
  if (!f || typeof f === "string" || !f.size) return { ok: false, error: "Add your CV: a PDF, a Word document or a photo of it." };
  if (f.size > CV_MAX) return { ok: false, error: "That file is too big (over 3 MB). Save it as a PDF, or take a photo of it instead." };
  const bytes = new Uint8Array(await f.arrayBuffer());
  const c = checkCv(bytes, f.name || "CV");
  if (!c.ok) return c;
  return { ok: true, bytes: c.kind === "jpg" ? new Uint8Array(stripJpegMeta(Buffer.from(bytes))) : bytes, kind: c.kind, name: c.name };
}
/** Put a checked CV in private storage; hands back what goes on the application, or null if storage failed. */
async function storeCv(up: Extract<Upload, { ok: true }>, at: string): Promise<ApplicantCv | null> {
  const key = newCvKey(up.kind);
  try {
    await saveCv(key, up.bytes, CV_TYPE[up.kind]);
  } catch (e) {
    console.error("[cv]", e);
    return null;
  }
  return { key, name: up.name, kind: up.kind, size: up.bytes.length, at };
}

/**
 * Public: put an application on the network feed, with their CV. The form comes as FormData: "data" (the answers, as
 * JSON) and "cv" (the file). Same spam guards as the quote page: a hidden trap box and limits.
 */
export async function applyNow(fd: FormData): Promise<ApplyResult> {
  if (!(fd instanceof FormData)) return { ok: false, error: "Invalid request." };
  let r0: Record<string, unknown> | null = null;
  try { r0 = JSON.parse(String(fd.get("data") ?? "")); } catch { /* checked below */ }
  if (!r0 || typeof r0 !== "object") return { ok: false, error: "Invalid request." };
  const raw = r0;
  if (typeof r0.website === "string" && r0.website.trim()) return { ok: true }; // only bots fill the hidden box: nothing is saved
  if (r0.over16 !== true) return { ok: false, error: "You need to be 16 or over to apply.", field: "over16" };
  if (r0.consent !== true) return { ok: false, error: "Tick the box to share your application with roofing companies.", field: "consent" };
  const p = ApplicationForm.safeParse(raw);
  if (!p.success) return { ok: false, ...firstError(p.error) };
  const v = p.data;
  const up = await readCvUpload(fd.get("cv"));
  if (!up.ok) return { ok: false, error: up.error, field: "cv" };
  const hdr = await headers();
  const ip = (hdr.get("x-forwarded-for") ?? "").split(",")[0].trim() || hdr.get("x-real-ip") || "unknown";
  const ipHash = createHash("sha256").update(`rooflink-apply|${ip}`).digest("hex").slice(0, 24);
  const jar = await cookies();
  const mine = jar.get(COOKIE)?.value;
  const key = randomBytes(24).toString("base64url");
  const cv = await storeCv(up, new Date().toISOString());
  if (!cv) return { ok: false, error: "Couldn't upload your CV. Check your signal and try again.", field: "cv" };
  try {
    const res = await mutateDb((db): { ok: true } | { error: string; field?: string } => {
      const now = Date.now();
      const at = new Date(now).toISOString();
      if (mine && db.applicants.some((a) => a.key === mine)) return { error: "You've already applied on this phone. Open your application to change it." };
      const same = db.applicants.find((a) => digits(a.phone) === digits(v.phone));
      if (same) {
        tellApplicant(db, same, "rooflink", "D&G Roof Network: here's the private link to your roofing application:", "recruitment: link again", at);
        return { error: "There's already an application with this mobile number. We've texted it the private link again.", field: "phone" };
      }
      if (db.applicants.filter((a) => a.ipHash === ipHash && now - Date.parse(a.createdAt) < DAY).length >= 3) return { error: "Too many applications from this connection today. Please try again tomorrow." };
      if (db.applicants.filter((a) => now - Date.parse(a.createdAt) < 3_600_000).length >= 60) return { error: "We're very busy right now. Please try again in a few minutes." };
      const a: Applicant = {
        ...v, town: knownTown(v.town), id: nextId(db, "ap"), key, status: "open", createdAt: at, updatedAt: at,
        expiresAt: new Date(now + OPEN_DAYS * DAY).toISOString(), consentVersion: RECRUIT_CONSENT_VERSION, ipHash, picks: {}, cv,
      };
      db.applicants.push(a);
      announce(db, a, at);
      tellApplicant(db, a, "rooflink", `D&G Roof Network: thanks ${a.name.split(" ")[0]}, your application is live. Roofing companies will message you here, and we'll text you when they do. Your private link (keep it to yourself):`, "recruitment: applied", at, "Your roofing application is live");
      return { ok: true };
    });
    if ("error" in res) { await deleteCv(cv.key); return { ok: false, error: res.error, field: res.field }; }
  } catch (e) {
    console.error("[apply]", e);
    await deleteCv(cv.key);
    return { ok: false, error: "Couldn't send that. Check your signal and try again." };
  }
  jar.set(COOKIE, key, cookieOpts);
  revalidatePath("/", "layout");
  deliverSoon();
  return { ok: true };
}

/** Applicant: run a change on their own application (found by the private key on this browser). */
async function asApplicant(fn: (db: Db, a: Applicant, at: string) => string | void): Promise<Result> {
  const k = (await cookies()).get(COOKIE)?.value ?? "";
  if (!k) return fail("Open your application from the link we texted you first.");
  try {
    const id = await mutateDb((db) => {
      const a = db.applicants.find((x) => x.key === k) ?? no("We can't find your application. It may have been deleted.");
      return fn(db, a, new Date().toISOString());
    });
    revalidatePath("/", "layout");
    deliverSoon();
    return { ok: true, id: id || undefined };
  } catch (e) {
    if (e instanceof UserError) return fail(e.message);
    console.error("[apply]", e);
    return fail("Couldn't save that. Check your signal and try again.");
  }
}

/** Applicant: change what they wrote. */
export async function updateApplication(raw: unknown): Promise<ApplyResult> {
  const p = ApplicationForm.safeParse(raw);
  if (!p.success) return { ok: false, ...firstError(p.error) };
  const v = p.data;
  const r = await asApplicant((db, a, at) => {
    if (digits(v.phone) !== digits(a.phone) && db.applicants.some((x) => x.id !== a.id && digits(x.phone) === digits(v.phone))) no("Another application already uses that mobile number.");
    Object.assign(a, { ...v, town: knownTown(v.town), updatedAt: at });
  });
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

/** Applicant: add or replace their CV (FormData with "cv"). The old file is deleted once the new one is saved. */
export async function replaceMyCv(fd: FormData): Promise<ApplyResult> {
  if (!(fd instanceof FormData)) return { ok: false, error: "Invalid request." };
  if (!(await cookies()).get(COOKIE)?.value) return { ok: false, error: "Open your application from the link we texted you first." };
  const up = await readCvUpload(fd.get("cv"));
  if (!up.ok) return { ok: false, error: up.error, field: "cv" };
  const cv = await storeCv(up, new Date().toISOString());
  if (!cv) return { ok: false, error: "Couldn't upload your CV. Check your signal and try again.", field: "cv" };
  let old: string | undefined;
  const r = await asApplicant((_db, a, at) => {
    old = a.cv && !a.cv.sample ? a.cv.key : undefined;
    a.cv = { ...cv, at };
    a.updatedAt = at;
  });
  if (!r.ok) { await deleteCv(cv.key); return { ok: false, error: r.error, field: "cv" }; }
  if (old) await deleteCv(old);
  return { ok: true };
}

/** Applicant: hide it for now, or put it back up (another 90 days). */
export async function setApplicationLive(live: boolean): Promise<Result> {
  return asApplicant((db, a, at) => {
    if (a.status === "hired" && !live) no("Your application is already off the feed.");
    a.status = live ? "open" : "paused";
    if (live) { a.expiresAt = new Date(Date.parse(at) + OPEN_DAYS * DAY).toISOString(); a.hiredBy = undefined; a.hiredAt = undefined; }
    a.updatedAt = at;
  });
}

/** Applicant: "I've found work", with a company on the network or elsewhere. Takes them off the feed. */
export async function foundWork(where: string): Promise<Result> {
  if (typeof where !== "string" || where.length > 40) return fail("Invalid request.");
  return asApplicant((db, a, at) => {
    const ok = where === "elsewhere" || db.orgs.some((o) => o.id === where && o.kind === "roofer");
    if (!ok) no("Pick the company, or 'Somewhere else'.");
    markHired(db, a, where, at);
    if (where !== "elsewhere") a.picks[where] = { stage: "hired", at, by: a.name };
  });
}

/** Applicant: delete everything (the application, their CV and every message with companies). */
export async function deleteApplication(): Promise<Result> {
  let files: string[] = [];
  const r = await asApplicant((db, a) => { files = removeApplicants(db, new Set([a.id])); });
  if (r.ok) { (await cookies()).delete(COOKIE); await deleteCvs(files); }
  return r;
}

// ---------------- Roofing companies ----------------

const STAGE_IDS = Object.keys(STAGES) as Stage[];

/** A company moves someone along its own private list (or takes them off it with ""). "hired" takes them off the feed. */
export async function setPick(applicantId: string, stage: string, note?: string): Promise<Result> {
  if (typeof applicantId !== "string" || applicantId.length > 40) return fail("Invalid request.");
  if (stage !== "" && !STAGE_IDS.includes(stage as Stage)) return fail("Pick a stage.");
  if (note !== undefined && (typeof note !== "string" || note.length > 300)) return fail("Keep the note under 300 characters.");
  return act((db, { user, org }, now) => {
    if (org.kind !== "roofer" || !canManage(user.role)) no("Only the owner or office can do this.");
    const a = db.applicants.find((x) => x.id === applicantId) ?? no("This application has been taken down.");
    if (a.status === "hired" && a.hiredBy !== org.id) no(`${a.name.split(" ")[0]} has already found work.`);
    setStage(db, a, org, stage === "" ? null : (stage as Stage), user.name, now, note?.trim());
  });
}

/** A company opened someone's full profile: counted once, so the applicant can see how many companies looked. */
export async function viewedApplicant(applicantId: string): Promise<Result> {
  if (typeof applicantId !== "string" || applicantId.length > 40) return fail("Invalid request.");
  return act((db, { org }) => {
    if (org.kind !== "roofer") return;
    const a = db.applicants.find((x) => x.id === applicantId);
    if (a && !(a.seenBy ?? []).includes(org.id)) a.seenBy = [...(a.seenBy ?? []), org.id];
  });
}
