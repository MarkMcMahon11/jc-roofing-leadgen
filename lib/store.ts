import "server-only";
import { cache } from "react";
import { promises as fs } from "fs";
import path from "path";
import os from "os";
import { topUpDemoShifts } from "./biz/demo-shifts";
import { applyDemoPhones, applyRealTeams, ensureStaff } from "./biz/staff";
import { applyDemoSignoffs } from "./records";

/** Brand colours of the real companies on the network (Cairn Campbell: blue and white). */
const BRANDS: Record<string, { color: string; accent?: string }> = { healeys: { color: "#1d4fa0", accent: "#d42027" }, cairn: { color: CAIRN_BLUE } };
/** public/brands/cairn-campbell.png is 1456 × 400. */
const CAIRN_LOGO_ASPECT = 1456 / 400;
import { demoMode } from "./session";
import { renamedFromJc } from "./rename-jc";
import { currentDemo, type DemoId } from "./demo";
import type { Db } from "./types";
import { CAIRN_BLUE, sampleLiability, seedDb } from "./seed";
import { defaultQuotePage } from "./quotepage";
import { seedFleet } from "./biz/fleet";
import { seedOutside } from "./biz/outside";
import { seedStatements } from "./biz/statements";
import { addSampleCvs, seedApplicants } from "./biz/recruit";
import { seedPosts } from "./biz/posts";

/**
 * Storage for the network document, two ways (same functions either way):
 *  - "database": Supabase (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY set). Table "kv" (key, value, version).
 *                Every write is compare-and-swap on `version`, retried, so several servers never overwrite each other.
 *  - "files":    .data/<doc>.json locally; the OS temp folder on a read-only host (demo only, wiped often).
 * A missing document is created from the demo seed.
 *
 * There is one document per demo (see lib/demo.ts): "rooflink" is the full network (Demo 2, and the only document
 * when DEMO_MODE=off), "rooflink-demo1" is Healeys + Cairn Campbell + one customer (Demo 1). Each request uses the demo
 * picked on the main page.
 */
const DEMO_HOST = !!process.env.VERCEL;
const dir = process.env.DATA_DIR ?? (DEMO_HOST ? path.join(os.tmpdir(), "rooflink-data") : path.join(process.cwd(), ".data"));
const DOCS: Record<DemoId, string> = { "1": "rooflink-demo1", "2": "rooflink" };
const FILE = (doc: string) => path.join(dir, `${doc}.json`);
const seedFor = (doc: string, now: number) => withDefaults(seedDb(now, { compact: doc === DOCS["1"] })); // demo extras (vans, quote page…) from the start

const sbUrl = () => process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
// Server-only key: SUPABASE_SERVICE_ROLE_KEY (set by hand) or SUPABASE_SECRET_KEY (set by the Vercel Marketplace Supabase integration)
const sbKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_SECRET_KEY?.trim();
const dbEnabled = () => !!(sbUrl() && sbKey());
export const storageMode = () => (dbEnabled() ? "database" : DEMO_HOST && !process.env.DATA_DIR ? "temporary" : "files");

const isDb = (v: unknown): v is Db => {
  const d = v as Db;
  return !!d && typeof d === "object" && d.version === 1 && Array.isArray(d.orders) && Array.isArray(d.products) && Array.isArray(d.movements);
};

/** Documents saved before a feature existed get its empty lists, so old data keeps working. */
const LISTS = ["customers", "jobs", "workers", "timesheets", "invoices", "hires", "leftovers", "messages", "legalAcceptances", "dataRequests", "homeowners", "serviceRequests", "heldOrders", "moneyChecks", "conversations", "loginCodes", "reminderTicks", "vehicles", "vanServices", "fines", "expenses", "outsideSuppliers", "outsideOrders", "statements", "applicants", "posts", "joinRequests", "cisMonths"] as const;
function withDefaults(saved: Db): Db {
  const d = demoMode() ? renamedFromJc(saved) : saved;
  for (const k of LISTS) if (!Array.isArray(d[k])) (d as unknown as Record<string, unknown>)[k] = [];
  // Real companies' brand colours (Healeys: blue with a touch of red) — fixes data saved with the old colours
  for (const o of d.orgs ?? []) { const b = BRANDS[o.id]; if (b && (o.color !== b.color || o.accent !== b.accent)) Object.assign(o, b); }
  const plat = d.orgs?.find((o) => o.id === "rooflink"); if (plat && plat.name !== "RoofBridge") Object.assign(plat, { name: "RoofBridge", short: "RoofBridge" }); // renamed: D&G Roof Network became RoofBridge on 2 Jan 2027 (going nationwide)
  const sol = d.orgs?.find((o) => o.id === "solwaybm"); if (sol && sol.color === "#1e40af") sol.color = "#0e7490"; // keep demo colours distinct from Healeys
  // Demo only, once: named supplier teams and who's on the orders already moving. Real companies add their own staff.
  if (demoMode() && !d.staffNamed) { ensureStaff(d); d.staffNamed = true; }
  // Demo only: real companies show their own people (Healeys: Chris, Josh, Leroy, Rab), also in data saved before that
  if (demoMode()) { applyRealTeams(d); applyDemoPhones(d); applyDemoSignoffs(d); } // + sample signed records for the Records library
  // Demo only: the sample roofing companies get sample public liability insurance (checked), so homeowners can still be
  // matched with them now that matching needs checked insurance. Companies that joined through /start enter their own.
  if (demoMode()) for (const o of d.orgs ?? []) if (o.kind === "roofer" && !o.liability && !o.joinedAt) o.liability = sampleLiability(Date.now());
  // Demo only: Cairn Campbell's logo (blue and white) and instant-quote page, switched on once
  const cairn = demoMode() ? d.orgs?.find((o) => o.id === "cairn") : undefined;
  if (cairn && !cairn.logo) cairn.logo = { src: "/brands/cairn-campbell.png", aspect: CAIRN_LOGO_ASPECT, plate: "light", scale: 1, updatedAt: "2026-12-18T09:00:00.000Z", by: "Cairn Campbell" };
  if (cairn && !cairn.quotePage) cairn.quotePage = defaultQuotePage(true);
  // Demo only, once: Cairn's sample vans, garage visits, fines and running costs (made-up plates; dates relative to today)
  if (cairn && !d.fleetSeeded) { seedFleet(d, cairn.id, Date.now()); d.fleetSeeded = true; }
  if (cairn && cairn.crewDayTexts === undefined) cairn.crewDayTexts = true; // morning texts to the crew (queued only — the demo never sends)
  if (cairn && !d.outsideSeeded) { seedOutside(d, cairn.id, Date.now()); d.outsideSeeded = true; } // + a local merchant that isn't on the network
  // Demo only, once: suppliers' last two months of trade statements (from the sample order history), for data saved before them
  if (demoMode() && !d.statementsSeeded) { if (!d.statements.length) seedStatements(d, Date.now()); d.statementsSeeded = true; }
  // Demo only, once: people looking for roofing work on the network feed, and a hire as news
  if (demoMode() && !d.applicantsSeeded) { if (!d.applicants.length) seedApplicants(d, Date.now()); d.applicantsSeeded = true; }
  if (demoMode()) addSampleCvs(d); // the sample people's CVs, also in data saved before CVs
  if (demoMode() && !d.postsSeeded) { if (!d.posts.length) seedPosts(d, Date.now()); d.postsSeeded = true; }
  // Demo only: keep sample hours up to yesterday so the hours pages show a real working week (repeatable, ids fixed)
  if (demoMode()) topUpDemoShifts(d, Date.now());
  return d;
}

// ---------- files ----------
async function fileRead(doc: string): Promise<Db | null> {
  let text: string;
  try {
    text = await fs.readFile(FILE(doc), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
  try {
    const v = JSON.parse(text);
    if (isDb(v)) return withDefaults(v);
  } catch {
    /* quarantine below */
  }
  // Never treat a damaged file as empty (the next write would erase everything): move it aside and stop loudly.
  const aside = `${FILE(doc)}.corrupt-${Date.now()}`;
  await fs.rename(FILE(doc), aside).catch(() => {});
  throw new Error(`The data file was damaged and has been moved to ${aside}. Restore it, or delete it to start fresh.`);
}
async function fileWrite(doc: string, db: Db) {
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${FILE(doc)}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db));
  await fs.rename(tmp, FILE(doc));
}

// ---------- Supabase ----------
async function sb(q: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  const k = sbKey()!;
  const headers: Record<string, string> = { apikey: k, "Content-Type": "application/json", ...(init.headers ?? {}) };
  if (k.startsWith("eyJ")) headers.Authorization = `Bearer ${k}`;
  return fetch(`${sbUrl()}/rest/v1/${q}`, { ...init, headers, cache: "no-store", signal: AbortSignal.timeout(8000) });
}
async function dbRead(doc: string): Promise<{ value: Db | null; version: number }> {
  const r = await sb(`kv?key=eq.${doc}&select=value,version`);
  if (!r.ok) throw new Error(`Database read failed (${r.status})`);
  const rows = (await r.json()) as { value: unknown; version: number }[];
  if (!rows.length) return { value: null, version: 0 };
  if (!isDb(rows[0].value)) throw new Error("Database document has an unexpected shape"); // fail closed
  return { value: withDefaults(rows[0].value), version: rows[0].version };
}
async function dbWrite(doc: string, value: Db, version: number): Promise<boolean> {
  if (version === 0) {
    const r = await sb("kv", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ key: doc, value, version: 1 }) });
    if (r.status === 409) return false;
    if (!r.ok) throw new Error(`Database insert failed (${r.status})`);
    return true;
  }
  const r = await sb(`kv?key=eq.${doc}&version=eq.${version}`, {
    method: "PATCH",
    headers: { Prefer: "return=headers-only,count=exact" }, // don't send the whole document back
    body: JSON.stringify({ value, version: version + 1, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error(`Database update failed (${r.status})`);
  // Content-Range "*/1" = one row matched our version; "*/0" = someone else wrote first.
  return /\/([1-9]\d*)$/.test(r.headers.get("content-range") ?? "");
}

// ---------- shared ----------
let chain: Promise<unknown> = Promise.resolve();
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The document this request reads and writes: the demo picked on the main page (or the one real document). */
async function docNow(): Promise<string> {
  return DOCS[await currentDemo()];
}

/** One read of the network document per page request, however many components ask for it. */
export const getDb = cache(async (): Promise<Db> => readDb(await docNow()));

/** A given demo's document, whichever demo this browser is looking at (switching demos, daily jobs). */
export const getDbFor = (demo: DemoId) => readDb(DOCS[demo]);

// Server memory copy of each document: each page view only asks the database for the version number (a few bytes)
// and downloads the whole document again only when someone has changed it. Pages treat it as read-only.
const memo = new Map<string, { value: Db; version: number }>();
async function dbVersion(doc: string): Promise<number | null> {
  const r = await sb(`kv?key=eq.${doc}&select=version`);
  if (!r.ok) throw new Error(`Database read failed (${r.status})`);
  const rows = (await r.json()) as { version: number }[];
  return rows.length ? rows[0].version : null;
}

async function readDb(doc: string): Promise<Db> {
  if (dbEnabled()) {
    const v = await dbVersion(doc);
    const m = memo.get(doc);
    if (v !== null && m && m.version === v) return m.value;
    const { value, version } = await dbRead(doc);
    if (value) memo.set(doc, { value, version });
    return value ?? mutateIn(doc, () => undefined).then(() => readDb(doc));
  }
  const v = await fileRead(doc);
  if (v) return v;
  return locked(async () => {
    const again = await fileRead(doc);
    if (again) return again;
    const fresh = seedFor(doc, Date.now());
    await fileWrite(doc, fresh);
    return fresh;
  });
}

/** Read, let `fn` change the document in place, save. `fn` may run more than once (database retries): no side effects inside. */
function mutateIn<R>(doc: string, fn: (db: Db) => R): Promise<R> {
  return locked(async () => {
    if (!dbEnabled()) {
      const db = (await fileRead(doc)) ?? seedFor(doc, Date.now());
      const r = fn(db);
      db.rev++;
      await fileWrite(doc, db);
      return r;
    }
    for (let attempt = 0; attempt < 12; attempt++) {
      const { value, version } = await dbRead(doc);
      const db = value ?? seedFor(doc, Date.now());
      const r = fn(db);
      db.rev++;
      if (await dbWrite(doc, db, version)) {
        memo.set(doc, { value: db, version: version === 0 ? 1 : version + 1 });
        return r;
      }
      await sleep(15 + Math.random() * 45 * (attempt + 1));
    }
    throw new Error("The system is busy. Please try again.");
  });
}

/** Change the document this request is looking at (see mutateIn). */
export async function mutateDb<R>(fn: (db: Db) => R): Promise<R> {
  return mutateIn(await docNow(), fn);
}

/** Change a given demo's document (daily jobs run every demo). */
export const mutateDbFor = <R,>(demo: DemoId, fn: (db: Db) => R): Promise<R> => mutateIn(DOCS[demo], fn);

/** Throw the current demo's data away and start it again from a fresh seed. */
export async function resetDb() {
  const doc = await docNow();
  return mutateIn(doc, (db) => {
    const fresh = seedFor(doc, Date.now());
    for (const k of Object.keys(db)) delete (db as unknown as Record<string, unknown>)[k];
    Object.assign(db, fresh, { rev: 0 });
  });
}
