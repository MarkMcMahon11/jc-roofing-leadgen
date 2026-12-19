"use client";
// Pick a CV on a phone or computer: a PDF, a Word document, or a photo of a paper CV (shrunk here first, so it uploads
// quickly on a weak signal). The server checks the file again by its contents.
import { useRef, useState } from "react";
import { Camera, FileText, Upload } from "lucide-react";
import { CV_ACCEPT, CV_MAX, cvLabel } from "@/lib/biz/cv";

const isImage = (f: File) => f.type.startsWith("image/") || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name);

/** A photo, made a JPEG of up to 2000 px on the long side: sharp enough to read, small enough to send. */
async function photoToJpeg(f: File): Promise<File> {
  const img = await createImageBitmap(f);
  const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; // a see-through PNG goes on white, like paper
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.85));
  if (!blob) throw new Error("no blob");
  return new File([blob], `${f.name.replace(/\.[^.]+$/, "") || "CV photo"}.jpg`, { type: "image/jpeg" });
}

export function CvPicker({ value, onChange, error, label = "Your CV", hint }: {
  value: File | null; onChange: (f: File | null) => void; error?: boolean; label?: string; hint?: React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const pick = async (f: File | undefined) => {
    setProblem("");
    if (!f) return;
    try {
      setBusy(true);
      let file = f;
      if (isImage(f)) {
        try { file = await photoToJpeg(f); } catch { setProblem("Couldn't read that photo. Try a JPG photo or a PDF."); return; }
      } else if (!/\.(pdf|docx)$/i.test(f.name)) {
        setProblem(/\.doc$/i.test(f.name) ? "That's an old Word file (.doc). Save it as .docx or PDF first." : "Pick a PDF, a Word document (.docx) or a photo of your CV.");
        return;
      }
      if (file.size > CV_MAX) { setProblem("That file is too big (over 3 MB). Save it as a PDF, or take a photo of it instead."); return; }
      onChange(file);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = ""; // so picking the same file again still counts
    }
  };

  const kind = value ? (/\.pdf$/i.test(value.name) ? "pdf" : /\.docx$/i.test(value.name) ? "docx" : "jpg") : null;
  return (
    <div>
      <p className="mb-1 block text-sm font-semibold" id="cv-label">{label}</p>
      {hint && <p className="mb-2 text-sm text-mute">{hint}</p>}
      <input ref={input} type="file" accept={CV_ACCEPT} className="sr-only" aria-labelledby="cv-label" onChange={(e) => pick(e.target.files?.[0])} />
      {value && kind ? (
        <div className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${error ? "border-bad" : "border-edge"}`}>
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand"><FileText size={20} /></span>
          <span className="min-w-0 flex-1">
            <b className="block truncate text-sm">{value.name}</b>
            <span className="text-xs text-mute">{cvLabel({ kind, size: value.size })} · ready to send</span>
          </span>
          <button type="button" onClick={() => input.current?.click()} className="inline-flex min-h-11 items-center rounded-full border border-edge bg-white px-4 text-sm font-semibold">Change</button>
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => input.current?.click()}
          className={`flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 py-5 text-center transition hover:border-brand ${error ? "border-bad bg-bad-tint" : "border-slate-400"}`}>
          <span className="flex items-center gap-2 font-semibold text-brand">{busy ? "Getting it ready…" : <><Upload size={18} aria-hidden />Upload your CV</>}</span>
          <span className="text-xs text-mute">PDF, Word or a photo of a paper CV <Camera size={13} aria-hidden className="inline align-[-2px]" /> <span className="whitespace-nowrap">· up to 3 MB</span></span>
        </button>
      )}
      {problem && <p role="alert" className="mt-2 text-sm font-medium text-bad">{problem}</p>}
    </div>
  );
}
