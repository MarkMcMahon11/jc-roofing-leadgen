// The Records pages for each side of the network: suppliers (/s/records), roofers (/r/records), system owner (/admin/records).
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { findRecord, recordsFor, type RecordFilter } from "@/lib/records";
import type { RecordKind } from "@/lib/signoff";
import { RecordsLibrary } from "./RecordsLibrary";
import { RecordDoc } from "./RecordDoc";

type Side = "supplier" | "roofer" | "platform";
const BASE: Record<Side, string> = { supplier: "/s/records", roofer: "/r/records", platform: "/admin/records" };
const KINDS: Record<Side, RecordKind[]> = { supplier: ["delivery", "collection", "goods_in"], roofer: ["delivery", "collection", "job"], platform: ["delivery", "collection", "goods_in", "job"] };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.slice(0, 100);

export async function RecordsIndex({ side, searchParams }: { side: Side; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { db, org } = await requireMe(side);
  const sp = await searchParams;
  const f: RecordFilter = { q: one(sp.q), kind: one(sp.kind), show: one(sp.show), org: side === "platform" ? one(sp.org) || undefined : undefined };
  const rows = recordsFor(db, side === "platform" ? "all" : org.id);
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Records</h1>
      <p className="mb-4 text-sm text-mute">
        {side === "platform"
          ? "Every signed hand-over across the network, filed under each business that keeps it."
          : `Every signed hand-over for ${org.short}, filed automatically — ${side === "supplier" ? "deliveries, collections and lorries booked in at the yard" : "deliveries, collections and customers signing jobs off"}. Open one to print it or save it as a PDF.`}
      </p>
      <RecordsLibrary db={db} rows={rows} base={BASE[side]} f={f} kinds={KINDS[side]} orgFilter={side === "platform"} />
    </>
  );
}

export async function RecordShow({ side, params }: { side: Side; params: Promise<{ kind: string; id: string }> }) {
  const { db, org } = await requireMe(side);
  const { kind, id } = await params;
  const r = findRecord(db, side === "platform" ? "all" : org.id, kind, decodeURIComponent(id));
  if (!r) notFound();
  return <RecordDoc db={db} r={r} back={BASE[side]} />;
}
