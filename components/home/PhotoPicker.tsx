"use client";
// Homeowner photos of the problem: take one with the camera or pick from the library. Each is shrunk on the phone to a
// ~1280 px JPEG before it's sent — quick on a weak signal, and re-drawing it drops the location data hidden in the photo.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, ImagePlus, X } from "lucide-react";
import { addRequestPhoto } from "@/lib/biz/marketplace-actions";
import { CameraCapture } from "./CameraCapture";

export type Picked = { id: string; b64: string; url: string };

async function shrink(f: File): Promise<Picked> {
  let img: ImageBitmap | HTMLImageElement;
  try { img = await createImageBitmap(f); } catch {
    img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = URL.createObjectURL(f); });
  }
  const w = img.width, h = img.height;
  const scale = Math.min(1, 1280 / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  if ("close" in img) img.close();
  const dataUrl = c.toDataURL("image/jpeg", 0.8);
  return { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, b64: dataUrl.split(",")[1] ?? "", url: dataUrl };
}

/** Upload picked photos to a request one after another. Returns how many failed. */
export async function sendPhotos(token: string, photos: Picked[], onProgress?: (done: number) => void) {
  let failed = 0;
  for (const [i, p] of photos.entries()) {
    const r = await addRequestPhoto(token, p.b64).catch(() => ({ ok: false as const, error: "" }));
    if (!r.ok) failed++;
    onProgress?.(i + 1);
  }
  return failed;
}

export function PhotoPicker({ photos, onChange, max, disabled }: { photos: Picked[]; onChange: (p: Picked[]) => void; max: number; disabled?: boolean }) {
  const cam = useRef<HTMLInputElement>(null);
  const lib = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [live, setLive] = useState(false);
  const room = max - photos.length;
  // Phones/tablets with touch open their own camera app; computers get a live camera in the page
  const takePhoto = () => {
    const touch = window.matchMedia("(pointer: coarse)").matches;
    if (touch || !navigator.mediaDevices?.getUserMedia) cam.current?.click();
    else setLive(true);
  };
  const latest = useRef(photos);
  useEffect(() => { latest.current = photos; }, [photos]);

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setErr(""); setBusy(true);
    const list = [...files].filter((f) => f.type.startsWith("image/") || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name)).slice(0, room);
    const out: Picked[] = [];
    for (const f of list) { try { out.push(await shrink(f)); } catch { setErr("One photo couldn't be read — try a different one."); } }
    if (files.length > room) setErr(`Up to ${max} photos — the first ${room} were added.`);
    onChange([...photos, ...out]);
    setBusy(false);
    if (cam.current) cam.current.value = "";
    if (lib.current) lib.current.value = "";
  };

  const btn = "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-edge bg-card px-3 text-sm font-semibold hover:border-brand disabled:opacity-50 sm:flex-none";
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={takePhoto} disabled={disabled || busy || room <= 0}><Camera size={18} aria-hidden />Take photo</button>
        <button type="button" className={btn} onClick={() => lib.current?.click()} disabled={disabled || busy || room <= 0}><ImagePlus size={18} aria-hidden />From library</button>
        <input ref={cam} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => add(e.target.files)} />
        <input ref={lib} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => add(e.target.files)} />
      </div>
      {live && <CameraCapture left={room} onClose={() => setLive(false)} onFallback={() => lib.current?.click()}
        onShot={(url) => onChange([...latest.current, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, b64: url.split(",")[1] ?? "", url }])} />}
      {busy && <p className="mt-2 text-sm text-mute">Getting your photos ready…</p>}
      {err && <p className="mt-2 text-sm font-semibold text-bad">{err}</p>}
      {photos.length > 0 && (
        <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {photos.map((p, i) => (
            <li key={p.id} className="relative aspect-square overflow-hidden rounded-xl ring-1 ring-edge">
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview of a just-taken photo */}
              <img src={p.url} alt={`Photo ${i + 1} of the problem`} className="size-full object-cover" />
              {!disabled && <button type="button" onClick={() => onChange(photos.filter((x) => x.id !== p.id))} aria-label={`Remove photo ${i + 1}`} className="absolute right-1 top-1 grid size-9 place-items-center rounded-full bg-black/65 text-white"><X size={16} aria-hidden /></button>}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-mute">{photos.length}/{max} · Only the roofers you choose can see them. Location data is removed from each photo.</p>
    </div>
  );
}

/** Tracking page: add more photos to a request that's already been sent. */
export function AddMorePhotos({ token, room }: { token: string; room: number }) {
  const router = useRouter();
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [progress, setProgress] = useState("");
  const [msg, setMsg] = useState("");
  const send = async () => {
    setMsg(""); setProgress(`Sending 0 of ${photos.length}…`);
    const failed = await sendPhotos(token, photos, (d) => setProgress(`Sending ${d} of ${photos.length}…`));
    setProgress("");
    setMsg(failed ? `${failed} photo${failed === 1 ? "" : "s"} didn't send — check your signal and try again.` : "✓ Sent — your roofers can see them now.");
    if (!failed) setPhotos([]);
    router.refresh();
  };
  if (room <= 0) return <p className="text-sm text-mute">You&apos;ve added the most photos for this request.</p>;
  return (
    <div>
      <PhotoPicker photos={photos} onChange={setPhotos} max={room} disabled={!!progress} />
      {photos.length > 0 && <button type="button" onClick={send} disabled={!!progress} className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white disabled:opacity-60">{progress || `Send ${photos.length} photo${photos.length === 1 ? "" : "s"}`}</button>}
      {msg && <p className={`mt-2 text-sm font-semibold ${msg.startsWith("✓") ? "text-good" : "text-bad"}`}>{msg}</p>}
    </div>
  );
}
