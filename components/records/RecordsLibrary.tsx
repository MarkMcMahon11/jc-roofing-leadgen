// Records library: every signed hand-over a business keeps, searchable, each opening as a printable signed document.
import Link from "next/link";
import type { Db } from "@/lib/types";
import { filterRecords, recordCounts, type RecordFilter, type RecordRow } from "@/lib/records";
import { RECORD_LABEL, type RecordKind } from "@/lib/signoff";
import { when } from "@/lib/format";
import { Badge, Card, Empty, btnPrimary, input, label } from "@/components/ui";

export const RECORD_ICON: Record<RecordKind, string> = { delivery: "🚚", collection: "🏬", goods_in: "🚛", job: "🏠" };
const SHOW = 200;

export function RecordsLibrary({ db, rows, base, f, kinds, orgFilter }: {
  db: Db;
  rows: RecordRow[]; // everything this business keeps
  base: string; // "/s/records"
  f: RecordFilter;
  kinds: RecordKind[]; // record types this kind of business has
  orgFilter?: boolean; // system owner: filter by business
}) {
  const list = filterRecords(rows, f);
  const counts = recordCounts(rows);
  const businesses = orgFilter ? db.orgs.filter((o) => o.kind !== "platform") : [];
  const filtered = !!(f.q || (f.kind && f.kind !== "all") || (f.show && f.show !== "all") || f.org);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {kinds.map((k) => (
          <Link key={k} href={`${base}?kind=${k}`} className={`rounded-xl border p-3 ${f.kind === k ? "border-brand bg-brand-tint" : "border-edge bg-card"}`}>
            <div className="text-2xl font-bold tabular">{counts.by[k]}</div>
            <div className="text-sm font-medium">{RECORD_ICON[k]} {RECORD_LABEL[k]}{counts.by[k] === 1 ? "" : "s"}</div>
          </Link>
        ))}
      </div>

      <Card>
        <form method="get" action={base} className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end" role="search">
          <label className="block"><span className={label}>Search</span><input name="q" defaultValue={f.q} placeholder="Name, order, job, company, document no." className={input} /></label>
          <label className="block"><span className={label}>Type</span>
            <select name="kind" defaultValue={f.kind ?? "all"} className={input}>
              <option value="all">All types</option>
              {kinds.map((k) => <option key={k} value={k}>{RECORD_LABEL[k]}s</option>)}
            </select>
          </label>
          <label className="block"><span className={label}>Show</span>
            <select name="show" defaultValue={f.show ?? "all"} className={input}>
              <option value="all">Everything</option>
              <option value="problems">Problems reported ({counts.problems})</option>
              <option value="unsigned">Not signed ({counts.unsigned})</option>
            </select>
          </label>
          {orgFilter && (
            <label className="block sm:col-span-3"><span className={label}>Business</span>
              <select name="org" defaultValue={f.org ?? ""} className={input}>
                <option value="">All businesses</option>
                {businesses.map((o) => <option key={o.id} value={o.id}>{o.short}</option>)}
              </select>
            </label>
          )}
          <div className="flex gap-2"><button className={btnPrimary}>Search</button>{filtered && <Link href={base} className="inline-flex min-h-10 items-center px-2 text-sm font-semibold text-brand">Clear</Link>}</div>
        </form>
      </Card>

      <Card title={filtered ? `${list.length} matching record${list.length === 1 ? "" : "s"}` : `All records (${rows.length})`}>
        {list.length ? (
          <ul className="-mx-4 divide-y divide-edge">
            {list.slice(0, SHOW).map((r) => (
              <li key={`${r.kind}-${r.id}`}>
                <Link href={`${base}/${r.kind}/${encodeURIComponent(r.id)}`} className="flex items-start gap-3 px-4 py-3 hover:bg-black/[0.03]">
                  <span aria-hidden className="mt-0.5 text-xl">{RECORD_ICON[r.kind]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <b className="font-mono text-sm">{r.no}</b>
                      <span className="text-sm text-mute">{RECORD_LABEL[r.kind]}</span>
                      {!r.s.allGood && <Badge tone="red">Problem</Badge>}
                      {r.s.unsigned && <Badge tone="amber">Not signed</Badge>}
                    </span>
                    <span className="block font-medium">{r.title}</span>
                    <span className="block text-sm text-mute">{r.from} → {r.to}</span>
                    <span className="block text-sm">{r.s.unsigned ? `Not signed — ${r.s.unsigned}` : `✍️ ${r.s.name}${r.s.role ? ` · ${r.s.role}` : ""}`} <span className="text-mute">· {when(r.at)}</span></span>
                  </span>
                  <span aria-hidden className="self-center text-mute">›</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <Empty>{filtered ? "No records match. Try a different search." : "No signed records yet. Every delivery, collection and sign-off is filed here automatically."}</Empty>}
        {list.length > SHOW && <p className="mt-2 text-sm text-mute">Showing the newest {SHOW} of {list.length}. Search to narrow it down.</p>}
      </Card>
    </div>
  );
}
