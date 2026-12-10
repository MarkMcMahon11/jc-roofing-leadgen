"use client";
// Live camera for computers and tablets without a native camera picker: preview, tap the shutter, keep or retake.
// Phones use their own camera app instead (better quality, flash, focus).
import { useEffect, useRef, useState } from "react";
import { Camera, RotateCcw, SwitchCamera, X } from "lucide-react";

export function CameraCapture({ onShot, onClose, onFallback, left }: { onShot: (dataUrl: string) => void; onClose: () => void; onFallback: () => void; left: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [shot, setShot] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [count, setCount] = useState(0);

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (off) { s.getTracks().forEach((t) => t.stop()); return; }
        stream.current = s;
        if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => undefined); }
      } catch (e) {
        setErr((e as Error)?.name === "NotAllowedError" ? "Camera access was blocked. Allow the camera for this site in your browser, or choose a photo instead." : "No camera found on this device — choose a photo instead.");
      }
    })();
    return () => { off = true; stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  }, [facing]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const snap = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    setShot(c.toDataURL("image/jpeg", 0.85));
  };
  const keep = () => { if (!shot) return; onShot(shot); setShot(null); setCount((n) => n + 1); if (left - 1 <= 0) onClose(); };

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-black/90 p-3 text-white print:hidden" role="dialog" aria-modal="true" aria-label="Take a photo of the problem">
      <div className="flex items-center gap-2">
        <p className="font-semibold">Take a photo of the problem{count ? ` · ${count} added` : ""}</p>
        <button type="button" onClick={onClose} className="ml-auto inline-flex min-h-11 items-center gap-1 rounded-xl bg-white/15 px-3 font-semibold" aria-label="Close camera"><X size={18} aria-hidden />Done</button>
      </div>
      <div className="relative mx-auto mt-3 flex min-h-0 w-full max-w-3xl flex-1 items-center justify-center overflow-hidden rounded-2xl bg-black">
        {err ? (
          <div className="max-w-sm p-6 text-center">
            <p>{err}</p>
            <button type="button" onClick={() => { onClose(); onFallback(); }} className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-white px-4 font-semibold text-black">Choose a photo instead</button>
          </div>
        ) : (
          <>
            {/* The video stays mounted (hidden while reviewing) so the camera keeps running for the next photo */}
            <video ref={video} playsInline muted className={`max-h-full max-w-full object-contain ${shot ? "hidden" : ""}`} />
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the photo just taken */}
            {shot && <img src={shot} alt="The photo you just took" className="max-h-full max-w-full object-contain" />}
          </>
        )}
      </div>
      {!err && (
        <div className="mt-3 flex items-center justify-center gap-3 pb-2">
          {shot ? (
            <>
              <button type="button" onClick={() => setShot(null)} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white/15 px-4 font-semibold"><RotateCcw size={18} aria-hidden />Retake</button>
              <button type="button" onClick={keep} className="inline-flex min-h-12 items-center rounded-xl bg-brand px-5 font-bold">Use this photo</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))} className="grid size-12 place-items-center rounded-full bg-white/15" aria-label="Switch camera"><SwitchCamera size={20} aria-hidden /></button>
              <button type="button" onClick={snap} disabled={left <= 0} className="grid size-16 place-items-center rounded-full bg-white text-black ring-4 ring-white/40 disabled:opacity-50" aria-label="Take photo"><Camera size={26} aria-hidden /></button>
              <span className="w-12 text-center text-xs text-white/70">{left} left</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
