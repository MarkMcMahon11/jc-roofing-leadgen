"use client";
// "Get it signed": a button that opens a full-screen form to hand to whoever is receiving something —
// their name and role, whether everything's there, their signature, and an optional photo.
// Used for every hand-over: van deliveries, counter collections, "we've received it" on site,
// lorries booked in at the yard, and the homeowner signing a finished job off.
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import type { Result } from "@/lib/act";
import type { SignoffInput } from "@/lib/signoff";
import { SIGNING_FLAG } from "@/lib/ui-flags";
import { SignaturePad } from "./SignaturePad";
import { shrinkPhoto } from "./shrink-photo";

export type SignoffSheetConfig = {
  title: string; // "Sign for delivery"
  intro: string; // "Hand the phone to the person receiving it."
  facts?: [string, string][]; // order no., company, site…
  items?: string[]; // what's being handed over
  nameLabel?: string;
  defaultName?: string;
  rolePlaceholder?: string;
  fromLabel?: string; // lorries: "Delivered by (lorry driver)"
  conditionLabel?: string;
  okLabel?: string;
  badLabel?: string;
  badPlaceholder?: string;
  photo?: "optional" | "none";
  unsigned?: { label: string; reasonLabel: string; reasonPlaceholder: string; needsPhoto: boolean }; // "Nobody there to sign?"
  submitLabel: string;
  done: string; // toast after saving
};

const box = "mt-1 min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base text-ink";

export function SignoffButton({ label, className, config, submit, extra }: {
  label: React.ReactNode;
  className?: string;
  config: SignoffSheetConfig;
  submit: (v: SignoffInput) => Promise<Result>;
  extra?: () => string | null; // a check on the page's own fields before opening (e.g. counts); returns an error
}) {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={trigger} type="button" className={className ?? "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-base font-bold text-white"} onClick={() => { const e = extra?.(); setErr(e ?? ""); if (!e) setOpen(true); }}>
        {label}
      </button>
      {err && <p role="alert" className="mt-1 text-sm font-semibold text-bad">{err}</p>}
      {/* On <body>: glass cards create their own layer, which would trap a full-screen form under the header */}
      {open && createPortal(<Sheet config={config} submit={submit} close={() => { setOpen(false); trigger.current?.focus(); }} />, document.body)}
    </>
  );
}

function Sheet({ config: c, submit, close }: { config: SignoffSheetConfig; submit: (v: SignoffInput) => Promise<Result>; close: () => void }) {
  const id = useId();
  const router = useRouter();
  const [name, setName] = useState(c.defaultName ?? "");
  const [role, setRole] = useState("");
  const [from, setFrom] = useState("");
  const [ok, setOk] = useState<boolean | null>(null);
  const [note, setNote] = useState("");
  const [sig, setSig] = useState<string | null>(null);
  const [photo, setPhoto] = useState<{ b64: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [nobody, setNobody] = useState(false);
  const [why, setWhy] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const first = useRef<HTMLInputElement>(null);

  // Full screen while open: no page scroll underneath, Esc closes, and the pop-ups stay away until it's done
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.body.dataset[SIGNING_FLAG] = "1";
    first.current?.focus();
    return () => { document.body.style.overflow = overflow; delete document.body.dataset[SIGNING_FLAG]; };
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !pending) close(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [pending, close]);

  const missing = [
    !nobody && name.trim().length < 2 && "their name",
    ok === null && "whether everything's OK",
    ok === false && note.trim().length < 3 && "what's wrong",
    !nobody && !sig && "a signature",
    nobody && why.trim().length < 3 && "why nobody signed",
    nobody && c.unsigned?.needsPhoto && !photo && "a photo of where it was left",
  ].filter(Boolean) as string[];

  const send = () => start(async () => {
    setErr("");
    const r = await submit({
      name: nobody ? "" : name, role: nobody ? undefined : role || undefined, from: from || undefined,
      allGood: ok === true, note: note || undefined,
      sig: nobody ? undefined : sig ?? undefined, photo: photo?.b64, unsigned: nobody ? why : undefined,
    });
    if (!r.ok) { setErr(r.error); return; }
    window.dispatchEvent(new CustomEvent("rl-toast", { detail: c.done }));
    close();
    router.refresh();
  });

  return (
    <div className="fixed inset-0 z-[75] flex items-stretch justify-center bg-black/60 sm:items-center sm:p-4 print:hidden" role="dialog" aria-modal="true" aria-labelledby={`${id}-t`}>
      <div className="flex h-[100dvh] w-full max-w-lg flex-col overflow-hidden bg-card text-ink shadow-2xl sm:h-auto sm:max-h-[92dvh] sm:rounded-2xl">
        <div className="flex items-start gap-3 border-b border-edge px-4 py-3">
          <span aria-hidden className="text-2xl">✍️</span>
          <div className="min-w-0 flex-1">
            <h2 id={`${id}-t`} className="text-lg font-extrabold leading-tight">{c.title}</h2>
            <p className="text-sm text-mute">{c.intro}</p>
          </div>
          <button type="button" onClick={close} disabled={pending} className="grid size-11 shrink-0 place-items-center rounded-lg text-xl hover:bg-black/5" aria-label="Close without signing">✕</button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 text-sm">
          {(c.facts?.length || c.items?.length) ? (
            <div className="rounded-xl border border-edge p-3">
              {c.facts?.length ? <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">{c.facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-mute">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl> : null}
              {c.items?.length ? (
                <details className={c.facts?.length ? "mt-2" : ""}>
                  <summary className="inline-flex min-h-10 cursor-pointer items-center font-semibold text-brand">What&apos;s being signed for ({c.items.length})</summary>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">{c.items.map((x, i) => <li key={i}>{x}</li>)}</ul>
                </details>
              ) : null}
            </div>
          ) : null}

          {c.fromLabel && (
            <label className="block font-semibold">{c.fromLabel} <span className="font-normal text-mute">(optional)</span>
              <input value={from} onChange={(e) => setFrom(e.target.value)} maxLength={80} autoComplete="off" className={box} />
            </label>
          )}

          {!nobody && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block font-semibold">{c.nameLabel ?? "Name of the person signing"}
                <input ref={first} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" className={box} />
              </label>
              <label className="block font-semibold">Their role / company <span className="font-normal text-mute">(optional)</span>
                <input value={role} onChange={(e) => setRole(e.target.value)} maxLength={80} autoComplete="off" placeholder={c.rolePlaceholder} className={box} />
              </label>
            </div>
          )}

          <fieldset>
            <legend className="font-semibold">{c.conditionLabel ?? "Is everything there and in good condition?"}</legend>
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              {([[true, c.okLabel ?? "Yes — all there"], [false, c.badLabel ?? "Something's wrong / missing"]] as const).map(([v, l]) => (
                <label key={String(v)} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 ${ok === v ? "border-brand bg-brand-tint" : "border-edge"}`}>
                  <input type="radio" name={`${id}-ok`} checked={ok === v} onChange={() => setOk(v)} className="size-5" />{l}
                </label>
              ))}
            </div>
          </fieldset>
          {ok === false && (
            <label className="block font-semibold">What&apos;s wrong?
              <textarea rows={2} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} placeholder={c.badPlaceholder ?? "e.g. 70 slates not 80, one roll of lead missing"} className={`${box} py-2`} />
            </label>
          )}

          {nobody ? (
            <div className="space-y-2 rounded-xl border-2 border-dashed border-amber-400 p-3">
              <label className="block font-semibold">{c.unsigned!.reasonLabel}
                <textarea rows={2} maxLength={200} value={why} onChange={(e) => setWhy(e.target.value)} placeholder={c.unsigned!.reasonPlaceholder} className={`${box} py-2`} />
              </label>
              <button type="button" onClick={() => setNobody(false)} className="inline-flex min-h-10 items-center font-semibold text-brand">← Someone&apos;s here to sign after all</button>
            </div>
          ) : (
            <div>
              <p className="mb-1.5 font-semibold">Signature</p>
              <SignaturePad onChange={setSig} signer={name.trim() || undefined} />
              {c.unsigned && <button type="button" onClick={() => { setNobody(true); setSig(null); }} className="mt-1 inline-flex min-h-10 items-center font-semibold text-mute underline">{c.unsigned.label}</button>}
            </div>
          )}

          {c.photo !== "none" && (
            <div>
              <p className="font-semibold">Photo {nobody && c.unsigned?.needsPhoto ? <span className="font-normal text-mute">(needed — where it was left)</span> : <span className="font-normal text-mute">(optional)</span>}</p>
              {photo ? (
                <div className="mt-1 flex items-start gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.url} alt="Photo to go with the signature" className="h-24 w-24 rounded-lg object-cover ring-1 ring-edge" />
                  <button type="button" className="inline-flex min-h-10 items-center rounded-lg border border-edge px-3 font-semibold" onClick={() => setPhoto(null)}>Retake</button>
                </div>
              ) : (
                <label className="mt-1 inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-lg border border-edge px-3 font-semibold">
                  {busy ? "Preparing photo…" : "📷 Take photo"}
                  <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setBusy(true);
                    try { setPhoto(await shrinkPhoto(f)); } finally { setBusy(false); }
                  }} />
                </label>
              )}
            </div>
          )}
        </div>

        <div className="border-t border-edge px-4 py-3">
          {err && <p role="alert" className="mb-2 text-sm font-semibold text-bad">{err}</p>}
          {missing.length > 0 && <p className="mb-2 text-xs text-mute">Still needed: {missing.join(", ")}.</p>}
          <button type="button" disabled={pending || busy || missing.length > 0} onClick={send} className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand px-4 text-base font-bold text-white disabled:opacity-50">
            {pending ? "Saving…" : c.submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
