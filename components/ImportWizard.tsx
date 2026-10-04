"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { applyImport, previewImport } from "@/lib/import-actions";
import type { PreviewRow } from "@/lib/importer";
import { Badge, Card, btnGhost, btnPrimary, input } from "./ui";

type Tab = "link" | "file" | "text" | "photo";
/** Shrink a phone photo to ~1600 px JPEG so it uploads fast and fits the server's size limit. */
async function shrink(f: File): Promise<{ base64: string; type: string }> {
  const img = await createImageBitmap(f);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return { base64: c.toDataURL("image/jpeg", 0.85).split(",")[1] ?? "", type: "image/jpeg" };
}
const toB64 = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] ?? ""); r.onerror = rej; r.readAsDataURL(f); });

export function ImportWizard({ ai }: { ai: boolean }) {
  const [tab, setTab] = useState<Tab>("link");
  const [link, setLink] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<PreviewRow[] | null>(null);
  const [setStock, setSetStock] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const preview = () => start(async () => {
    setMsg(null); setRows(null);
    const src = tab === "link" ? { kind: "link" as const, link }
      : tab === "text" ? { kind: "text" as const, text }
      : tab === "file" ? (file ? { kind: "file" as const, name: file.name, base64: await toB64(file) } : null)
      : file ? await shrink(file).then((s) => ({ kind: "photo" as const, base64: s.base64, mediaType: s.type })) : null;
    if (!src) return setMsg({ ok: false, t: "Choose a file first." });
    if (src.kind === "file" && file && file.size > 3_000_000) return setMsg({ ok: false, t: "That file is over 3 MB — save just the stock sheet as CSV and try again." });
    const r = await previewImport(src);
    if (!r.ok) setMsg({ ok: false, t: r.error });
    else { setRows(r.rows); if (r.usedAi) setMsg({ ok: true, t: "Read with AI — check every line before saving." }); }
  });
  const save = () => rows && start(async () => {
    const r = await applyImport(rows, setStock);
    if (!r.ok) setMsg({ ok: false, t: r.error });
    else { setMsg({ ok: true, t: `Done: ${r.created} new items, ${r.updated} updated. They're on the Yard stock page now.` }); setRows(null); router.refresh(); }
  });

  const TABS: [Tab, string][] = [["link", "Paste a link"], ["file", "Upload a file"], ["text", "Paste rows"], ["photo", "Photo of stock book"]];
  return (
    <div className="space-y-5">
      <Card>
        <div className="mb-4 flex flex-wrap gap-2" role="tablist">
          {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? btnPrimary : btnGhost} onClick={() => { setTab(k); setFile(null); }}>{l}</button>)}
        </div>
        {tab === "link" && (
          <div className="space-y-2">
            <input className={input} placeholder="https://docs.google.com/spreadsheets/d/…" value={link} onChange={(e) => setLink(e.target.value)} />
            <p className="text-xs text-mute">Google Sheets: Share → General access → &quot;Anyone with the link&quot; → Copy link. Dropbox and OneDrive share links work too.</p>
          </div>
        )}
        {(tab === "file" || tab === "photo") && (
          <div className="space-y-2">
            <input type="file" className={input + " py-2"} accept={tab === "file" ? ".csv,.xlsx,.tsv,.txt" : "image/*"} capture={tab === "photo" ? "environment" : undefined} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <p className="text-xs text-mute">{tab === "file" ? "Excel (.xlsx) or CSV. If your system is Sage, QuickBooks or similar, export the stock report to Excel first." : ai ? "Lay the page flat, good light, whole page in the shot. One page at a time." : "Photo reading needs the AI switched on — use a spreadsheet for now."}</p>
          </div>
        )}
        {tab === "text" && <textarea className={input + " min-h-40 py-2 font-mono text-xs"} placeholder={"Code\tItem\tQty\tPrice\tBay\nSL-1\tSpanish slate 500x250\t5200\t1.15\tA1"} value={text} onChange={(e) => setText(e.target.value)} />}
        <button className={`${btnPrimary} mt-4`} disabled={pending} onClick={preview}>{pending && !rows ? "Reading…" : "Read it"}</button>
        {msg && <p role="status" className={`mt-3 rounded-lg p-2 text-sm ${msg.ok ? "bg-good-tint text-good" : "bg-bad-tint text-bad"}`}>{msg.t}</p>}
      </Card>

      {rows && (
        <Card title={`Preview — ${rows.filter((r) => r.action === "new").length} new, ${rows.filter((r) => r.action === "update").length} updates`}>
          <div className="-mx-4 max-h-[60vh] overflow-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="sticky top-0 bg-white"><tr className="border-b border-edge text-left text-xs uppercase text-mute"><th className="px-4 py-2">Include</th><th className="px-4 py-2">Code</th><th className="px-4 py-2">Item</th><th className="px-4 py-2">Qty</th><th className="px-4 py-2">Price</th><th className="px-4 py-2">Bay</th></tr></thead>
              <tbody className="divide-y divide-edge">
                {rows.map((r, i) => (
                  <tr key={i} className={r.action === "skip" ? "opacity-40" : ""}>
                    <td className="px-4 py-2"><input type="checkbox" className="size-5" aria-label={`Include ${r.name}`} checked={r.action !== "skip"} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, action: e.target.checked ? (x.matchedSku ? "update" : "new") : "skip" } : x)))} /></td>
                    <td className="px-4 py-2"><span className="whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs font-semibold text-white">{r.finalCode}</span>{r.note && <div className="text-[11px] text-mute">{r.note}</div>}</td>
                    <td className="px-4 py-2">{r.name} {r.action === "new" ? <Badge tone="green">new</Badge> : r.action === "update" ? <Badge tone="blue">update</Badge> : null}</td>
                    <td className="px-4 py-2 tabular">{r.qty ?? "—"}</td>
                    <td className="px-4 py-2 tabular">{r.price !== undefined ? `£${r.price}` : "—"}</td>
                    <td className="px-4 py-2">{r.location ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={setStock} onChange={(e) => setSetStock(e.target.checked)} /> Set stock levels to these quantities (recorded as a stock count)</label>
          <div className="mt-3 flex gap-2"><button className={btnPrimary} disabled={pending} onClick={save}>Save to the system</button><button className={btnGhost} onClick={() => setRows(null)}>Cancel</button></div>
        </Card>
      )}
    </div>
  );
}
