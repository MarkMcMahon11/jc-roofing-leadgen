// One signed record as a document: who handed what to whom, where and when, the condition, and the signature.
// Prints cleanly (the app's header and menus hide when printing) so it can be saved as a PDF or filed on paper.
import Link from "next/link";
import type { Db } from "@/lib/types";
import type { RecordRow } from "@/lib/records";
import { RECORD_LABEL } from "@/lib/signoff";
import { lineTotal } from "@/lib/engine";
import { productOf, userName } from "@/lib/views";
import { dateOnly, num, when } from "@/lib/format";
import { CompanyMark } from "@/components/CompanyMark";
import { PrintButton } from "@/components/biz/photos/PrintButton";
import { RECORD_ICON } from "./RecordsLibrary";

const SRC = { delivery: "order", collection: "order", goods_in: "po", job: "job" } as const;

export function RecordDoc({ db, r, back }: { db: Db; r: RecordRow; back: string }) {
  const s = r.s;
  const src = `/api/signoff/${SRC[r.kind]}/${encodeURIComponent(r.id)}`;
  const order = r.kind === "delivery" || r.kind === "collection" ? db.orders.find((o) => o.id === r.id) : undefined;
  const po = r.kind === "goods_in" ? db.purchaseOrders.find((p) => p.id === r.id) : undefined;
  const job = r.kind === "job" ? db.jobs.find((j) => j.id === r.id) : undefined;
  const issuer = db.orgs.find((o) => o.id === (order?.supplierId ?? po?.supplierId ?? job?.rooferId));
  const keepers = r.orgs.map((id) => db.orgs.find((o) => o.id === id)?.short).filter(Boolean).join(" and ");
  const facts: [string, string][] = order ? [
    ["Order", order.id], ["Job", order.jobRef], ["Supplier", r.from], ["Roofer", r.to],
    [r.kind === "delivery" ? "Delivered to" : "Collected from", r.kind === "delivery" ? order.siteAddress : r.from],
    ...(order.van ? [["Vehicle", order.van] as [string, string]] : []),
  ] : po ? [
    ["Purchase order", po.id], ["Manufacturer", po.vendor], ["Received at", r.where],
    ...(po.haulier ? [["Haulier", po.haulier] as [string, string]] : []), ...(po.vehicle ? [["Vehicle", po.vehicle] as [string, string]] : []),
  ] : job ? [
    ["Job", `${job.ref} · ${job.title}`], ["Roofer", r.from], ["Customer", r.to], ["Address", job.address],
    ...(job.startDate ? [["Started", dateOnly(job.startDate)] as [string, string]] : []),
  ] : [];
  const items: [string, string][] = order
    ? order.lines.map((l) => [num(lineTotal(l)), `${productOf(db, order.supplierId, l.sku)?.name ?? l.sku}${l.sub?.status === "approved" ? ` + ${productOf(db, order.supplierId, l.sub.sku)?.name ?? l.sub.sku}` : ""}`])
    : po ? po.lines.map((l) => [`${num(l.received ?? l.qty)} of ${num(l.qty)}`, productOf(db, po.supplierId, l.sku)?.name ?? l.sku]) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={back} className="inline-flex min-h-10 items-center text-sm text-brand">← Records</Link>
        <PrintButton>🖨️ Print / save as PDF</PrintButton>
      </div>

      <article className="mx-auto max-w-3xl rounded-2xl border border-edge bg-card p-5 shadow-sm print:max-w-none print:border-0 print:p-0 print:shadow-none sm:p-8" aria-labelledby="doc-title">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-edge pb-4">
          <div className="flex items-center gap-3">
            {issuer && <CompanyMark org={issuer} height={44} />}
            <div>
              <h1 id="doc-title" className="text-xl font-extrabold">{RECORD_ICON[r.kind]} {RECORD_LABEL[r.kind]}</h1>
              <p className="text-sm text-mute">{issuer?.name?.replace(" (demo)", "")}</p>
            </div>
          </div>
          <div className="text-sm sm:text-right print:text-right">
            <div className="font-mono text-base font-bold">{r.no}</div>
            <div className="text-mute">{when(r.at)}</div>
            <div className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-bold ${s.unsigned ? "bg-warn-tint text-warn" : "bg-good-tint text-good"}`}>{s.unsigned ? "NOT SIGNED" : "SIGNED"}</div>
          </div>
        </header>

        <dl className="mt-4 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          {facts.map(([k, v]) => <div key={k} className="grid grid-cols-[8rem_1fr] gap-2"><dt className="text-mute">{k}</dt><dd className="font-medium">{v}</dd></div>)}
        </dl>

        {items.length > 0 && (
          <table className="mt-5 w-full text-sm">
            <caption className="mb-1 text-left font-semibold">{po ? "Received (of ordered)" : "Items"}</caption>
            <thead><tr className="border-b border-edge text-left text-mute"><th scope="col" className="w-28 py-1.5 font-medium">Qty</th><th scope="col" className="py-1.5 font-medium">Item</th></tr></thead>
            <tbody>{items.map(([q, n], i) => <tr key={i} className="border-b border-edge/60"><td className="py-1.5 tabular">{q}</td><td className="py-1.5">{n}</td></tr>)}</tbody>
          </table>
        )}

        <section className="mt-5 rounded-xl border border-edge p-4" aria-label="Condition">
          <p className="text-sm text-mute">{r.kind === "job" ? "Happy with the work?" : "Everything there and in good condition?"}</p>
          <p className={`text-base font-bold ${s.allGood ? "text-good" : "text-bad"}`}>{s.allGood ? (r.kind === "job" ? "✓ Yes — happy with it" : "✓ Yes — all there") : `⚠ ${s.note ?? "Problem reported"}`}</p>
        </section>

        <section className="mt-5 grid gap-5 sm:grid-cols-[1fr_auto]" aria-label="Signature">
          <div>
            <p className="text-sm text-mute">{r.kind === "job" ? "Signed off by" : r.kind === "goods_in" ? "Received and signed for by" : r.kind === "collection" ? "Collected and signed for by" : "Received and signed for by"}</p>
            {s.unsigned ? (
              <p className="mt-1 font-semibold text-warn">Not signed — {s.unsigned}</p>
            ) : (
              <>
                {s.sig && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`${src}/sig`} alt={`Signature of ${s.name}`} className="mt-1 h-28 w-full max-w-sm rounded-lg object-contain ring-1 ring-edge print:ring-0" style={{ background: "#fff" }} />
                )}
                <p className="mt-1 border-t border-ink/40 pt-1 text-sm"><b>{s.name}</b>{s.role ? ` · ${s.role}` : ""}</p>
              </>
            )}
            <p className="text-sm text-mute">{when(s.at)}</p>
            {s.from && <p className="mt-2 text-sm">Delivered by: <b>{s.from}</b></p>}
          </div>
          {s.photo && (
            <a href={`${src}/photo`} target="_blank" rel="noopener" className="block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${src}/photo`} alt="Photo taken at the hand-over" className="h-36 w-36 rounded-lg object-cover ring-1 ring-edge" />
            </a>
          )}
        </section>

        <footer className="mt-6 border-t border-edge pt-3 text-xs text-mute">
          Recorded by {userName(db, s.by)} on D&amp;G Roof Network OS, {when(s.at)}. A copy is kept in the records of {keepers}. Document {r.no}.
        </footer>
      </article>
    </div>
  );
}
