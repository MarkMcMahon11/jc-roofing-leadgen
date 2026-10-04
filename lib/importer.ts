// Bring a supplier's existing stock list into the system: spreadsheet link, uploaded file, pasted text or a photo
// of a paper stock book. Pure functions here (tested in importer.test.ts); fetching and AI live in import-sources.ts.
import type { Product } from "./types";

export type Field = "code" | "name" | "category" | "unit" | "qty" | "price" | "location" | "minLevel" | "vendor";
export type Mapping = Partial<Record<Field, number>>; // field -> column index

export type ImportItem = {
  code?: string; name: string; category?: string; unit?: string; qty?: number; price?: number; location?: string; minLevel?: number; vendor?: string;
};
export type PreviewRow = ImportItem & { action: "update" | "new" | "skip"; matchedSku?: string; finalCode: string; note?: string };

// ---------- table parsing ----------
/** RFC-4180-ish CSV (also handles tabs and semicolons, as pasted from Excel). */
export function parseDelimited(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const first = clean.split(/\r?\n/, 1)[0] ?? "";
  const delim = first.includes("\t") ? "\t" : (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (q) {
      if (c === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"' && cell === "") q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some((x) => x !== ""));
}

const SYN: Record<Field, string[]> = {
  code: ["code", "sku", "ref", "reference", "item code", "product code", "part", "part no", "part number", "stock code", "item no", "barcode"],
  name: ["name", "item", "description", "product", "product name", "item name", "desc", "material", "details"],
  category: ["category", "cat", "group", "type", "department", "range"],
  unit: ["unit", "uom", "units", "unit of measure", "per", "pack"],
  qty: ["qty", "quantity", "stock", "on hand", "in stock", "count", "level", "balance", "qty on hand", "stock level", "amount", "no"],
  price: ["price", "trade price", "sell", "sell price", "rate", "cost", "unit price", "£", "price £", "each"],
  location: ["location", "bay", "bin", "shelf", "rack", "yard", "where", "aisle"],
  minLevel: ["min", "minimum", "min level", "reorder level", "reorder point", "min stock", "reorder"],
  vendor: ["supplier", "vendor", "manufacturer", "brand", "make", "maker"],
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9£ ]/g, " ").replace(/\s+/g, " ").trim();

/** Find the header row (first row in the top 10 with ≥2 recognised headings) and map its columns. */
export function guessMapping(table: string[][]): { headerRow: number; mapping: Mapping; confidence: number } {
  let best = { headerRow: 0, mapping: {} as Mapping, confidence: 0 };
  for (let r = 0; r < Math.min(10, table.length); r++) {
    const mapping: Mapping = {};
    table[r].forEach((h, i) => {
      const n = norm(h);
      if (!n) return;
      for (const f of Object.keys(SYN) as Field[]) {
        if (mapping[f] !== undefined) continue;
        if (SYN[f].includes(n) || SYN[f].some((s) => s.length > 3 && n.includes(s))) { mapping[f] = i; break; }
      }
    });
    const score = Object.keys(mapping).length + (mapping.name !== undefined ? 2 : 0) + (mapping.qty !== undefined ? 1 : 0);
    if (score > best.confidence) best = { headerRow: r, mapping, confidence: score };
  }
  return best;
}

const toNum = (s: string | undefined): number | undefined => {
  if (s === undefined) return undefined;
  const t = s.replace(/[£,\s]/g, "").replace(/[a-z]+$/i, "");
  if (t === "" || !/^-?\d*\.?\d+$/.test(t)) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
};

export function tableToItems(table: string[][], headerRow: number, m: Mapping): ImportItem[] {
  const out: ImportItem[] = [];
  for (const row of table.slice(headerRow + 1)) {
    const get = (f: Field) => (m[f] !== undefined ? row[m[f]!]?.trim() : undefined);
    const name = get("name") ?? "";
    if (!name || /^(total|sub ?total)/i.test(name)) continue;
    const qty = toNum(get("qty"));
    const price = toNum(get("price"));
    const minLevel = toNum(get("minLevel"));
    out.push({
      code: get("code") || undefined, name: name.slice(0, 120), category: get("category") || undefined, unit: get("unit") || undefined,
      qty: qty === undefined ? undefined : Math.max(0, Math.round(qty)), price: price === undefined ? undefined : Math.max(0, Math.round(price * 100) / 100),
      location: get("location") || undefined, minLevel: minLevel === undefined ? undefined : Math.max(0, Math.round(minLevel)), vendor: get("vendor") || undefined,
    });
  }
  return out;
}

// ---------- matching and unique codes ----------
const key = (s: string) => norm(s).replace(/ /g, "");

/** Code prefix from the category or the name's first word, e.g. "Lead code 4" → "LD". */
const PREFIX: [RegExp, string][] = [[/slate/i, "SL"], [/tile/i, "TL"], [/ridge/i, "RD"], [/verge/i, "VG"], [/batten/i, "BT"], [/sarking/i, "SK"], [/membrane|felt|sheet/i, "MB"], [/lead/i, "LD"], [/nail|screw|fix|hook/i, "NL"], [/gutter/i, "GT"], [/pipe/i, "DP"], [/fascia|soffit/i, "FS"], [/vent/i, "VN"], [/grp|resin|topcoat|mat\b/i, "GR"], [/cement|sand|mortar/i, "CM"], [/timber|board|osb|ply/i, "TM"]];
export function makeCode(name: string, category: string | undefined, taken: Set<string>): string {
  const src = `${category ?? ""} ${name}`;
  const prefix = PREFIX.find(([re]) => re.test(src))?.[1] ?? (norm(name).replace(/[^a-z]/g, "").slice(0, 2).toUpperCase() || "IT");
  for (let n = 1; n < 100000; n++) {
    const c = `${prefix}-${String(n).padStart(4, "0")}`;
    if (!taken.has(c)) { taken.add(c); return c; }
  }
  throw new Error("Ran out of codes");
}

export const cleanCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 24);

/**
 * Match each imported line to an existing product (by code, then exact name) or mark it new.
 * Every item ends with a unique code: its own (cleaned) if free, otherwise a generated one. Duplicates inside the file are merged.
 */
export function buildPreview(items: ImportItem[], existing: Product[]): PreviewRow[] {
  const byCode = new Map(existing.map((p) => [p.sku.toUpperCase(), p]));
  const byName = new Map(existing.map((p) => [key(p.name), p]));
  const taken = new Set(existing.map((p) => p.sku.toUpperCase()));
  const seen = new Map<string, PreviewRow>();
  const rows: PreviewRow[] = [];
  for (const it of items) {
    const code = it.code ? cleanCode(it.code) : "";
    const match = (code && byCode.get(code)) || byName.get(key(it.name));
    const dupKey = match ? match.sku : code || key(it.name);
    const prev = seen.get(dupKey);
    if (prev) {
      if (it.qty !== undefined) prev.qty = (prev.qty ?? 0) + it.qty;
      prev.note = "Merged duplicate lines";
      continue;
    }
    let row: PreviewRow;
    if (match) row = { ...it, action: "update", matchedSku: match.sku, finalCode: match.sku };
    else {
      const finalCode = code && !taken.has(code) ? (taken.add(code), code) : makeCode(it.name, it.category, taken);
      row = { ...it, action: "new", finalCode, note: code && finalCode !== code ? `Code ${code} already used — given ${finalCode}` : it.code ? undefined : "New code generated" };
    }
    seen.set(dupKey, row);
    rows.push(row);
  }
  return rows;
}
