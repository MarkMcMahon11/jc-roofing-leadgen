import { approveHomeownerMaterials } from "@/lib/biz/sitematerials-actions";
import type { choicesForJob } from "@/lib/biz/homechoices";
import { ActButton } from "@/components/ActButton";
import { Card, btnPrimary } from "@/components/ui";

/** Roofer job page: what the homeowner picked, what changes on the materials list, and one tap to approve and order. */
export function HomeownerChoicesCard({ jobId, c, canApprove }: { jobId: string; c: NonNullable<ReturnType<typeof choicesForJob>>; canApprove: boolean }) {
  return (
    <Card title="Homeowner's material choices">
      <div id="choices" className="scroll-mt-40" />
      <ul className="space-y-1 text-sm">{c.picks.map((p) => <li key={p.group}><span className="text-mute">{p.group}:</span> <b>{p.name}</b> <span className="font-mono text-xs text-mute">{p.sku}</span></li>)}</ul>
      {c.changes.length > 0 ? (
        <div className="mt-3 rounded-xl bg-brand-tint/50 p-3 text-sm">
          <p className="font-semibold">Changes to your materials list</p>
          <ul className="mt-1 space-y-0.5">{c.changes.map((x, i) => <li key={i}>{x.group}: {x.fromName ? <><s className="text-mute">{x.fromName}</s> → </> : "add "}<b>{x.toName}</b> ({x.qty.toLocaleString("en-GB")})</li>)}</ul>
          <p className="mt-1 text-xs text-mute">Same amounts as your list — check them before approving (tiles and slates cover different areas).</p>
        </div>
      ) : <p className="mt-2 text-sm text-mute">Their choices already match your materials list.</p>}
      {canApprove ? (
        <div className="mt-3"><ActButton action={approveHomeownerMaterials.bind(null, jobId)} className={btnPrimary}>✓ Approve &amp; order materials</ActButton>
          <p className="mt-1 text-xs text-mute">Orders from your trusted / nearest supplier with stock. If one runs short, the rest comes from another supplier. Everything is delivered to the site.</p></div>
      ) : <p className="mt-3 text-sm text-mute">The owner or office approves and orders.</p>}
    </Card>
  );
}
