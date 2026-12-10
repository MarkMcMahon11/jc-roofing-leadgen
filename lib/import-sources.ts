import "server-only";
// Turn whatever the yard gives us — a share link, an uploaded file, pasted text — into a table of cells.
import readXlsxFile from "read-excel-file/node";
import { parseDelimited } from "./importer";

const MAX_BYTES = 5_000_000;
// Only well-known file hosts, so the server can't be pointed at internal addresses.
const ALLOWED = [/^docs\.google\.com$/, /^drive\.google\.com$/, /\.googleusercontent\.com$/, /^(www\.)?dropbox\.com$/, /\.dropboxusercontent\.com$/, /^onedrive\.live\.com$/, /^1drv\.ms$/, /\.sharepoint\.com$/];

/** Rewrite common "share" links into direct-download links. */
export function directUrl(link: string): URL {
  let u: URL;
  try { u = new URL(link.trim()); } catch { throw new Error("That doesn't look like a link. Copy the full address starting with https://"); }
  if (u.protocol !== "https:") throw new Error("Use an https:// link.");
  if (!ALLOWED.some((re) => re.test(u.hostname))) throw new Error("Use a Google Sheets, Google Drive, Dropbox or OneDrive share link — or download the file and upload it.");
  const sheet = u.pathname.match(/^\/spreadsheets\/d\/([\w-]+)/);
  if (u.hostname === "docs.google.com" && sheet) {
    const gid = u.hash.match(/gid=(\d+)/)?.[1] ?? u.searchParams.get("gid") ?? "0";
    return new URL(`https://docs.google.com/spreadsheets/d/${sheet[1]}/export?format=csv&gid=${gid}`);
  }
  const file = u.pathname.match(/^\/file\/d\/([\w-]+)/);
  if (u.hostname === "drive.google.com" && file) return new URL(`https://drive.google.com/uc?export=download&id=${file[1]}`);
  if (u.hostname.endsWith("dropbox.com")) { u.searchParams.set("dl", "1"); return u; }
  if (u.hostname.endsWith("sharepoint.com") || u.hostname === "onedrive.live.com") { u.searchParams.set("download", "1"); return u; }
  return u;
}

async function fetchLimited(url: URL, hops = 0): Promise<{ bytes: Buffer; type: string }> {
  if (hops > 4) throw new Error("Too many redirects on that link.");
  const r = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(12000), headers: { "User-Agent": "DG-Roof-Network-OS-import" } });
  if (r.status >= 300 && r.status < 400) {
    const next = new URL(r.headers.get("location") ?? "", url);
    if (next.protocol !== "https:" || !ALLOWED.some((re) => re.test(next.hostname))) throw new Error("That link redirects somewhere we can't read. Download the file and upload it instead.");
    return fetchLimited(next, hops + 1);
  }
  if (r.status === 401 || r.status === 403 || r.status === 404) throw new Error("Couldn't open that link. In Google Sheets: Share → General access → \"Anyone with the link\" (Viewer), then copy the link again.");
  if (!r.ok) throw new Error(`The link returned an error (${r.status}).`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error("That file is over 5 MB.");
  return { bytes: buf, type: r.headers.get("content-type") ?? "" };
}

export async function tableFromBytes(bytes: Buffer, nameOrType: string): Promise<string[][]> {
  const isXlsx = /xlsx|spreadsheetml/i.test(nameOrType) || (bytes[0] === 0x50 && bytes[1] === 0x4b); // zip signature
  if (isXlsx) {
    const sheets = await readXlsxFile(bytes);
    const first = sheets[0]?.data ?? [];
    return first.map((row) => row.map((c) => (c === null || c === undefined ? "" : c instanceof Date ? c.toISOString().slice(0, 10) : String(c))));
  }
  const text = bytes.toString("utf8");
  if (/^\s*<(!doctype|html)/i.test(text)) throw new Error("That link opened a web page, not a spreadsheet. Make sure the sheet is shared as \"Anyone with the link\".");
  return parseDelimited(text);
}

export async function tableFromLink(link: string) {
  const { bytes, type } = await fetchLimited(directUrl(link));
  return tableFromBytes(bytes, type);
}
