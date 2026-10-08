import Link from "next/link";
import type { Me } from "@/lib/auth";
import type { Job } from "@/lib/types";
import { canManage } from "@/lib/biz/common";
import { removeJobPhoto, sendCustomerReport, setManufacturerRegistered } from "@/lib/biz/photo-actions";
import { dateOnly, when, ymd } from "@/lib/format";
import { Badge, Card, btnGhost, linkBtn } from "@/components/ui";
import { ActButton } from "@/components/ActButton";
import { PhotoUpload } from "./PhotoUpload";
import { GuaranteeForm } from "./GuaranteeForm";
import { photoUrl, STAGE_LABEL } from "./photoUrl";

const ORDER = ["before", "during", "after", "damage"] as const;

/** Job photos by stage, phone upload, customer report link, insurance report and guarantee. */
export function JobPhotos({ me, job }: { me: Me; job: Job }) {
  const { db, user } = me;
  const mgr = canManage(user.role);
  const insurance = job.type === "insurance" || !!job.insurance;
  const defaultStage = job.status === "complete" ? "after" : job.status === "in_progress" ? "during" : insurance ? "damage" : "before";
  const groups = ORDER.map((s) => ({ stage: s, photos: job.photos.filter((p) => p.stage === s) })).filter((g) => g.photos.length);
  const reportable = job.status !== "quoted" && job.status !== "cancelled";
  const who = (id: string) => db.users.find((u) => u.id === id)?.name ?? "";

  return (
    <Card title={`Photos (${job.photos.length})`} action={
      <div className="flex flex-wrap justify-end gap-x-3">
        {job.reportToken && <Link href={`/report/${job.reportToken}`} target="_blank" className={`${linkBtn} text-brand`}>Customer report</Link>}
        {mgr && insurance && <Link href={`/r/jobs/${job.id}/insurance`} className={`${linkBtn} text-brand`}>Insurance report</Link>}
      </div>
    }>
      <div className="space-y-4">
        {groups.length === 0 && <p className="text-sm text-mute">No photos yet. Take before photos when you arrive, and after photos when you finish — they go on the customer&apos;s report.</p>}
        {groups.map((g) => (
          <div key={g.stage}>
            <h3 className="mb-2 text-sm font-semibold">{STAGE_LABEL[g.stage]} <span className="font-normal text-mute">({g.photos.length})</span></h3>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {g.photos.map((p) => (
                <li key={p.key} className="min-w-0">
                  <a href={photoUrl(job.id, p.key)} target="_blank" rel="noreferrer" className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photoUrl(job.id, p.key)} alt={p.caption || `${STAGE_LABEL[p.stage]} photo`} loading="lazy" className="aspect-square w-full rounded-lg bg-slate-100 object-cover ring-1 ring-edge" />
                  </a>
                  {p.caption && <p className="mt-1 truncate text-xs" title={p.caption}>{p.caption}</p>}
                  <p className="truncate text-xs text-mute">{when(p.at)}{who(p.by) ? ` · ${who(p.by)}` : ""}</p>
                  {(mgr || p.by === user.id) && <ActButton action={removeJobPhoto.bind(null, job.id, p.key)} className={`${linkBtn} text-bad`} confirm="Remove this photo from the job?">Remove</ActButton>}
                </li>
              ))}
            </ul>
          </div>
        ))}
        {!(user.role === "crew" && job.status === "quoted") && job.status !== "cancelled" && <PhotoUpload jobId={job.id} defaultStage={defaultStage} />}

        {mgr && reportable && (
          <div className="space-y-3 border-t border-edge pt-4">
            <div>
              <h3 className="text-sm font-semibold">Customer report</h3>
              <p className="mb-2 text-xs text-mute">A private page for the customer with the job, before/after photos, materials and their guarantee. No login needed.</p>
              <div className="flex flex-wrap gap-2">
                {job.reportToken ? (
                  <>
                    <Link href={`/report/${job.reportToken}`} target="_blank" className={btnGhost}>Open report</Link>
                    <ActButton action={sendCustomerReport.bind(null, job.id, false)} className={btnGhost} confirm="Send the report link to the customer again?">Send link again</ActButton>
                    <ActButton action={sendCustomerReport.bind(null, job.id, true)} className={`${linkBtn} text-mute`} confirm="Make a new link? The old link will stop working.">New link</ActButton>
                  </>
                ) : (
                  <ActButton action={sendCustomerReport.bind(null, job.id, false)}>Create customer report link</ActButton>
                )}
              </div>
            </div>
            <div>
              <h3 className="text-sm font-semibold">Guarantee</h3>
              {job.guarantee ? (
                <div className="mt-1 space-y-2 text-sm">
                  <p>{job.guarantee.years}-year workmanship guarantee, issued {dateOnly(ymd(Date.parse(job.guarantee.issuedAt)))}.</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {job.guarantee.manufacturerRegistered ? <Badge tone="green">Registered with manufacturer</Badge> : <Badge tone="amber">Not registered with manufacturer</Badge>}
                    <ActButton action={setManufacturerRegistered.bind(null, job.id, !job.guarantee.manufacturerRegistered)} className={btnGhost}>{job.guarantee.manufacturerRegistered ? "Mark not registered" : "Mark registered"}</ActButton>
                  </div>
                  {job.status === "complete" && <details><summary className={`${linkBtn} cursor-pointer text-brand`}>Re-issue</summary><GuaranteeForm jobId={job.id} years={job.guarantee.years} /></details>}
                </div>
              ) : job.status === "complete" ? (
                <div className="mt-1"><GuaranteeForm jobId={job.id} years={job.type === "repair" ? 2 : 10} /></div>
              ) : (
                <p className="mt-1 text-sm text-mute">Issue the guarantee once the job is finished.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
