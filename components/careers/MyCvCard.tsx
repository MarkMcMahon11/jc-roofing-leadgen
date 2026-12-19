"use client";
// The applicant's own CV: open it, or swap it for a newer one. Companies always see the latest.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileText } from "lucide-react";
import type { ApplicantCv } from "@/lib/types";
import { cvLabel } from "@/lib/biz/cv";
import { replaceMyCv } from "@/lib/biz/recruit-actions";
import { CvPicker } from "./CvPicker";

export function MyCvCard({ cv }: { cv?: Pick<ApplicantCv, "kind" | "size" | "sample"> }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [open, setOpen] = useState(!cv);
  const [pending, setPending] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);

  const send = async () => {
    if (!file) { setErr("Pick your CV first."); return; }
    setPending(true); setErr("");
    try {
      const fd = new FormData();
      fd.set("cv", file);
      const r = await replaceMyCv(fd);
      if (!r.ok) { setErr(r.error); return; }
      setFile(null); setOpen(false); setDone(true);
      router.refresh();
    } catch {
      setErr("Couldn't upload your CV. Check your signal and try again.");
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="surface p-4" aria-labelledby="my-cv-h">
      <h2 id="my-cv-h" className="flex items-center gap-2 font-bold"><FileText size={18} aria-hidden className="text-brand" />Your CV</h2>
      {cv ? (
        <p className="mt-1 text-sm text-mute">Roofing company owners open this to see your background. {cv.sample ? "This one is a made-up sample for the demo." : cvLabel(cv)}</p>
      ) : (
        <p className="mt-1 text-sm text-mute">Add your CV so roofing company owners can see your background: jobs, school and training. A photo of a handwritten one is fine.</p>
      )}
      {done && <p role="status" className="mt-2 rounded-xl bg-good-tint px-3 py-2 text-sm font-medium text-good">Done. Companies now see your new CV.</p>}
      {cv && !open && (
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="/api/careers/cv/mine" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-full border border-edge px-4 text-sm font-semibold hover:border-brand">View my CV<span className="sr-only"> (opens in a new tab)</span></a>
          <button type="button" onClick={() => { setOpen(true); setDone(false); }} className="inline-flex min-h-11 items-center rounded-full border border-edge px-4 text-sm font-semibold hover:border-brand">Upload a new one</button>
        </div>
      )}
      {open && (
        <div className="mt-3 space-y-3">
          <CvPicker value={file} onChange={(f) => { setFile(f); setErr(""); }} error={!!err} label={cv ? "Your new CV" : "Your CV"} />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending || !file} onClick={send} className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 text-sm font-semibold text-white disabled:opacity-60">{pending ? "Uploading…" : cv ? "Use this CV" : "Add my CV"}</button>
            {cv && <button type="button" onClick={() => { setOpen(false); setFile(null); setErr(""); }} className="inline-flex min-h-11 items-center rounded-full border border-edge px-4 text-sm font-semibold">Cancel</button>}
          </div>
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-sm font-medium text-bad">{err}</p>}
    </section>
  );
}
