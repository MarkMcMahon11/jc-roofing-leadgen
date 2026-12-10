"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { uploadJobPhoto } from "@/lib/biz/photo-actions";
import { btnPrimary, input, label } from "@/components/ui";

const STAGES = [["before", "Before"], ["during", "During"], ["after", "After"], ["damage", "Damage"]] as const;

/** Shrink a phone photo to ~1280 px JPEG (fast on site signal, fits the upload limit). */
async function shrinkPhoto(f: File): Promise<string> {
  const img = await createImageBitmap(f);
  const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c.toDataURL("image/jpeg", 0.8).split(",")[1] ?? "";
}

export function PhotoUpload({ jobId, defaultStage }: { jobId: string; defaultStage: string }) {
  const [stage, setStage] = useState(defaultStage);
  const [caption, setCaption] = useState("");
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const router = useRouter();
  const busy = !!progress;

  async function upload(files: File[]) {
    setErr("");
    let done = 0;
    const errors: string[] = [];
    for (const f of files) {
      setProgress(`Uploading ${done + 1} of ${files.length}…`);
      try {
        const r = await uploadJobPhoto(jobId, stage, caption, await shrinkPhoto(f));
        if (!r.ok) errors.push(r.error);
        else done++;
      } catch {
        errors.push("A photo couldn't be read. Try again.");
      }
    }
    setProgress("");
    if (done) {
      setCaption("");
      router.refresh();
    }
    if (errors.length) setErr(`${done} of ${files.length} uploaded. ${errors[0]}`);
  }

  return (
    <div className="space-y-2 rounded-lg bg-slate-50 p-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[10rem_1fr]">
        <div>
          <label className={label} htmlFor={`stage-${jobId}`}>Stage</label>
          <select id={`stage-${jobId}`} className={input} value={stage} onChange={(e) => setStage(e.target.value)} disabled={busy}>
            {STAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div className="min-w-0">
          <label className={label} htmlFor={`cap-${jobId}`}>Caption (optional)</label>
          <input id={`cap-${jobId}`} className={input} value={caption} maxLength={120} onChange={(e) => setCaption(e.target.value)} placeholder="e.g. Rear slope, slipped slates" disabled={busy} />
        </div>
      </div>
      <label className={`${btnPrimary} w-full cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}>
        {progress || "📷 Take or add photos"}
        <input type="file" accept="image/*" capture="environment" multiple className="sr-only" disabled={busy} onChange={(e) => {
          const files = [...(e.target.files ?? [])].slice(0, 20);
          e.target.value = "";
          if (files.length) void upload(files);
        }} />
      </label>
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
    </div>
  );
}
