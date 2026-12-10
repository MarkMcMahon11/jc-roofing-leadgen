"use client";
// Company logo with the logo assistant: upload any logo (PNG, JPG, WebP or SVG) and it is cleaned, trimmed, sized and
// given the right backing for your header automatically — with a note for each decision, a live preview, and a size
// nudge if you want it. Everything happens in the browser; only the cleaned PNG is saved.
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, Upload } from "lucide-react";
import type { CompanyLogo, Org } from "@/lib/types";
import { fitLogo } from "@/lib/logo-fit";
import { removeLogo, saveLogo } from "@/lib/biz/logo-actions";
import { CompanyMark } from "./CompanyMark";

type Draft = { src: string; aspect: number; plate: CompanyLogo["plate"]; scale: number; notes: string[] };

async function runAssistant(file: File, bar: string): Promise<Draft> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("unreadable")); i.src = url; });
    const nw = img.naturalWidth || 512, nh = img.naturalHeight || 512;
    const k = Math.min(1, 1024 / Math.max(nw, nh));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(nw * k)); c.height = Math.max(1, Math.round(nh * k));
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, c.width, c.height);
    const px = g.getImageData(0, 0, c.width, c.height);
    const fit = fitLogo(px, bar);
    g.putImageData(px, 0, 0);
    // crop to the logo with a little breathing room, then save small
    const pad = Math.round(Math.max(fit.box.w, fit.box.h) * 0.04);
    const sx = Math.max(0, fit.box.x - pad), sy = Math.max(0, fit.box.y - pad);
    const sw = Math.min(c.width - sx, fit.box.w + pad * 2), sh = Math.min(c.height - sy, fit.box.h + pad * 2);
    const out = document.createElement("canvas");
    const s = Math.min(1, 320 / Math.max(sw, sh));
    out.width = Math.max(1, Math.round(sw * s)); out.height = Math.max(1, Math.round(sh * s));
    const o = out.getContext("2d")!;
    o.imageSmoothingQuality = "high";
    o.drawImage(c, sx, sy, sw, sh, 0, 0, out.width, out.height);
    return { src: out.toDataURL("image/png"), aspect: out.width / out.height, plate: fit.plate, scale: 1, notes: fit.notes };
  } finally { URL.revokeObjectURL(url); }
}

export function LogoStudio({ org }: { org: Pick<Org, "id" | "name" | "short" | "color" | "logo" | "kind"> }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();

  const pick = async (f?: File) => {
    if (!f) return;
    setErr("");
    if (f.size > 8_000_000) { setErr("That file is over 8 MB — use a smaller one."); return; }
    setBusy(true);
    try { setDraft(await runAssistant(f, org.color)); } catch { setErr("Couldn't read that image — try a PNG, JPG, WebP or SVG."); }
    setBusy(false);
    if (input.current) input.current.value = "";
  };
  const showing = draft ? { ...org, logo: { src: draft.src, aspect: draft.aspect, plate: draft.plate, scale: draft.scale, updatedAt: "", by: "" } } : org;
  const save = () => start(async () => {
    if (!draft) return;
    const r = await saveLogo(draft.src, draft.aspect, draft.plate, draft.scale);
    if (r.ok) { window.dispatchEvent(new CustomEvent("rl-toast", { detail: "✓ Logo saved — it's on every screen now." })); setDraft(null); router.refresh(); } else setErr(r.error ?? "Couldn't save.");
  });
  const remove = () => start(async () => { const r = await removeLogo(); if (r.ok) { setDraft(null); router.refresh(); } else setErr(r.error ?? ""); });

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="surface p-4 sm:p-5">
        <h2 className="text-lg font-bold">1. Upload your logo</h2>
        <p className="mt-1 text-sm text-mute">Any PNG, JPG, WebP or SVG. The logo assistant cleans it up and fits it for you — no cropping or resizing needed.</p>
        <button type="button" onClick={() => input.current?.click()} disabled={busy} data-guide="Upload your logo — the assistant fits it automatically" data-guide-p={org.logo ? "1" : "2"}
          className="mt-3 flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-edge p-4 text-sm font-semibold hover:border-brand">
          <Upload size={22} aria-hidden className="text-brand" />{busy ? "The assistant is fitting your logo…" : org.logo || draft ? "Choose a different logo" : "Choose your logo"}
        </button>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => pick(e.target.files?.[0])} />
        {err && <p className="mt-2 text-sm font-semibold text-bad">{err}</p>}
        {draft && (
          <div className="mt-4 rounded-2xl bg-brand-tint/60 p-3 text-sm">
            <p className="flex items-center gap-1.5 font-bold text-brand"><Sparkles size={16} aria-hidden />What the logo assistant did</p>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5">{draft.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
        )}
        {draft && (
          <div className="mt-4 space-y-3 text-sm">
            <label className="block font-semibold">Size <span className="font-normal text-mute">— the assistant set it; nudge it if you like</span>
              <input type="range" min={0.8} max={1.3} step={0.05} value={draft.scale} onChange={(e) => setDraft({ ...draft, scale: Number(e.target.value) })} className="mt-1 w-full accent-[var(--color-brand)]" />
            </label>
            <fieldset><legend className="font-semibold">Backing</legend>
              <div className="mt-1 flex flex-wrap gap-2">
                {([["none", "Straight on the glass"], ["light", "Light plate"], ["dark", "Dark plate"]] as const).map(([v, l]) => (
                  <label key={v} className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 ${draft.plate === v ? "border-brand bg-brand-tint" : "border-edge"}`}><input type="radio" name="plate" checked={draft.plate === v} onChange={() => setDraft({ ...draft, plate: v })} className="size-5" />{l}</label>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={pending} onClick={save} className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-60" data-guide="Happy with how it looks? Save it" data-guide-p="3">{pending ? "Saving…" : "Save logo"}</button>
              <button type="button" onClick={() => setDraft(null)} className="inline-flex min-h-11 items-center rounded-xl border border-edge px-4 font-semibold">Cancel</button>
            </div>
          </div>
        )}
        {!draft && org.logo && <button type="button" disabled={pending} onClick={remove} className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-bad">Remove logo (back to initials)</button>}
      </section>
      <section className="surface p-4 sm:p-5">
        <h2 className="text-lg font-bold">2. How it looks</h2>
        <p className="mt-1 text-sm text-mute">{draft ? "Preview — nothing changes until you save." : "What everyone sees now."}</p>
        {(["Light mode", "Dark mode"] as const).map((mode) => (
          <div key={mode} className="mt-3">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-mute">Your header · {mode}</p>
            <div className={mode === "Dark mode" ? "dark" : ""}>
              <div className="glass-bar flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-white" style={{ "--bar": org.color } as React.CSSProperties}>
                <CompanyMark org={showing} onColor />
                <span className="min-w-0"><b className="block truncate text-[15px] leading-tight">{org.name}</b><span className="text-xs text-white/90">Owner</span></span>
              </div>
            </div>
          </div>
        ))}
        {org.kind === "roofer" && (
          <div className="mt-3">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-mute">Homeowners see · quotes and roofer lists</p>
            <div className="flex items-center gap-2.5 rounded-xl border border-edge bg-card p-3">
              <CompanyMark org={showing} height={40} />
              <span className="min-w-0"><b className="block truncate">{org.name.replace(" (demo)", "")}</b><span className="text-xs text-mute">Verified roofer · {org.short}</span></span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
