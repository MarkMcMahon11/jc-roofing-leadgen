"use server";
// Import an existing stock list in two steps: preview (nothing saved) then apply.
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { getDb, mutateDb } from "./store";
import { SESSION_COOKIE, verifySession } from "./session";
import { buildPreview, guessMapping, tableToItems, cleanCode, type ImportItem, type PreviewRow } from "./importer";
import { tableFromBytes, tableFromLink } from "./import-sources";
import { aiEnabled, readStockPhoto, readStockTable } from "./ai";
import { parseDelimited } from "./importer";

type Source = { kind: "link"; link: string } | { kind: "file"; name: string; base64: string } | { kind: "text"; text: string } | { kind: "photo"; base64: string; mediaType: string };
export type PreviewResult = { ok: true; rows: PreviewRow[]; usedAi: boolean; headers?: string[] } | { ok: false; error: string };

async function manager() {
  const uid = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  const db = await getDb();
  const u = db.users.find((x) => x.id === uid);
  const org = u && db.orgs.find((o) => o.id === u.orgId);
  if (!u || !org || org.kind !== "supplier" || u.role !== "manager") throw new Error("Only the supplier's manager can import stock.");
  return { db, org, user: u };
}

const fromAi = (items: Awaited<ReturnType<typeof readStockPhoto>>): ImportItem[] =>
  items.filter((i) => i.name?.trim()).map((i) => ({
    code: i.code ?? undefined, name: i.name.trim().slice(0, 120), category: i.category ?? undefined, unit: i.unit ?? undefined,
    qty: i.qty === null ? undefined : Math.max(0, Math.round(i.qty)), price: i.price === null ? undefined : Math.max(0, Math.round(i.price * 100) / 100),
    location: i.location ?? undefined, minLevel: i.minLevel === null ? undefined : Math.max(0, Math.round(i.minLevel)), vendor: i.vendor ?? undefined,
  }));

export async function previewImport(src: Source): Promise<PreviewResult> {
  try {
    const { db, org } = await manager();
    const existing = db.products.filter((p) => p.supplierId === org.id);
    if (src.kind === "photo") {
      if (!aiEnabled()) return { ok: false, error: "Reading photos needs the AI switched on (ANTHROPIC_API_KEY). Use a spreadsheet link or file for now." };
      if (!/^image\/(jpeg|png|webp|gif)$/.test(src.mediaType)) return { ok: false, error: "Use a JPG or PNG photo." };
      if (src.base64.length > 7_000_000) return { ok: false, error: "That photo is too big — take it again at a lower resolution." };
      const items = fromAi(await readStockPhoto(src.base64, src.mediaType as "image/jpeg"));
      return { ok: true, rows: buildPreview(items, existing), usedAi: true };
    }
    let table: string[][];
    if (src.kind === "link") table = await tableFromLink(src.link);
    else if (src.kind === "file") {
      const bytes = Buffer.from(src.base64, "base64");
      if (bytes.length > 5_000_000) return { ok: false, error: "That file is over 5 MB." };
      table = await tableFromBytes(bytes, src.name);
    } else table = parseDelimited(src.text.slice(0, 500_000));
    if (!table.length) return { ok: false, error: "That file looks empty." };
    const g = guessMapping(table);
    let items = g.mapping.name !== undefined ? tableToItems(table, g.headerRow, g.mapping) : [];
    let usedAi = false;
    if (!items.length && aiEnabled()) { items = fromAi(await readStockTable(table)); usedAi = true; }
    if (!items.length) return { ok: false, error: "Couldn't find an item/description column. Make sure the first row has headings like Item, Qty, Price." };
    return { ok: true, rows: buildPreview(items, existing), usedAi, headers: table[g.headerRow] };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "Couldn't read that." };
  }
}

/** Save the previewed rows: update matched items, create new ones, and record quantities as a stock count. */
export async function applyImport(rows: PreviewRow[], setStock: boolean): Promise<{ ok: true; created: number; updated: number } | { ok: false; error: string }> {
  try {
    const { org, user } = await manager();
    if (!Array.isArray(rows) || rows.length > 5000) return { ok: false, error: "Too many rows." };
    const r = await mutateDb((db) => {
      let created = 0, updated = 0;
      const now = new Date().toISOString();
      const taken = new Set(db.products.filter((p) => p.supplierId === org.id).map((p) => p.sku));
      for (const row of rows) {
        if (row.action === "skip" || typeof row.name !== "string" || !row.name.trim()) continue;
        const num = (v: unknown, max = 1e6) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? v : undefined);
        let p = db.products.find((x) => x.supplierId === org.id && x.sku === row.matchedSku);
        if (!p) {
          let sku = cleanCode(String(row.finalCode ?? ""));
          if (!sku || taken.has(sku)) continue; // codes must stay unique
          taken.add(sku);
          p = { sku, supplierId: org.id, name: row.name.trim().slice(0, 120), category: (row.category || "Imported").slice(0, 40), unit: (row.unit || "each").slice(0, 20), price: num(row.price) ?? 0,
            location: (row.location || "").slice(0, 40), minLevel: num(row.minLevel) ?? 0, leadDays: 7, restockPack: 1, vendor: (row.vendor || "Unknown").slice(0, 60), active: true };
          db.products.push(p);
          created++;
          sku = p.sku;
        } else {
          if (num(row.price) !== undefined) p.price = num(row.price)!;
          if (row.location) p.location = row.location.slice(0, 40);
          if (num(row.minLevel) !== undefined) p.minLevel = num(row.minLevel)!;
          if (row.vendor) p.vendor = row.vendor.slice(0, 60);
          updated++;
        }
        const qty = num(row.qty);
        if (setStock && qty !== undefined) {
          const onHand = db.movements.filter((m) => m.supplierId === org.id && m.sku === p!.sku).reduce((s, m) => s + m.qty, 0);
          const change = Math.round(qty) - onHand;
          if (change !== 0) db.movements.push({ id: `m${(++db.counters.id).toString(36)}`, at: now, supplierId: org.id, sku: p.sku, qty: change, kind: "count", by: user.id, note: `Imported stock level ${qty}` });
        }
      }
      return { created, updated };
    });
    revalidatePath("/", "layout");
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "Import failed." };
  }
}
