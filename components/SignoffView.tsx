// Shows a sign-off: who signed, their role, when, the condition they reported, their signature and any photo.
import Link from "next/link";
import type { Signoff } from "@/lib/types";
import { when } from "@/lib/format";

export function SignoffView({ s, src, byName, verb = "Signed for by", record }: {
  s: Signoff;
  src: string; // "/api/signoff/order/HR-1053" — "/sig" and "/photo" are added
  byName?: string; // who held the phone
  verb?: string;
  record?: string; // link to the printable record
}) {
  return (
    <div className="space-y-2 text-sm">
      <p>
        {s.unsigned
          ? <><b className="text-warn">Not signed</b> — {s.unsigned}</>
          : <>✍️ {verb} <b>{s.name}</b>{s.role ? <span className="text-mute"> · {s.role}</span> : null}</>}
      </p>
      <p className="text-mute">{when(s.at)}{byName ? ` · recorded by ${byName}` : ""}{s.from ? ` · delivered by ${s.from}` : ""}</p>
      <p className={s.allGood ? "font-semibold text-good" : "font-semibold text-bad"}>{s.allGood ? "✓ All there and OK" : `⚠ Problem: ${s.note ?? "reported"}`}</p>
      {!s.allGood || !s.note ? null : <p className="text-mute">Note: {s.note}</p>}
      <div className="flex flex-wrap items-end gap-3">
        {s.sig && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`${src}/sig`} alt={`Signature of ${s.name}`} className="h-20 w-48 rounded-lg object-contain ring-1 ring-edge" style={{ background: "#fff" }} />
        )}
        {s.photo && (
          <a href={`${src}/photo`} target="_blank" rel="noopener" className="block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${src}/photo`} alt="Photo taken at the hand-over" className="h-20 w-20 rounded-lg object-cover ring-1 ring-edge" />
          </a>
        )}
      </div>
      {record && <Link href={record} className="inline-flex min-h-10 items-center font-semibold text-brand">📄 Open the signed record</Link>}
    </div>
  );
}
