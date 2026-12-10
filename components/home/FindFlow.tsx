"use client";
// Homeowner: emergency or quote → what and where → pick verified roofers (nearest, soonest free crew) → send.
import { CompanyMark } from "@/components/CompanyMark";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, BadgeCheck, CalendarClock, ClipboardList, HardHat, MapPin, ShieldCheck, Timer } from "lucide-react";
import type { RooferMatch } from "@/lib/biz/marketplace";
import { findRoofers, submitRequest } from "@/lib/biz/marketplace-actions";
import { MAX_REQUEST_PHOTOS } from "@/lib/biz/marketplace";
import { PhotoPicker, sendPhotos, type Picked } from "./PhotoPicker";

type JobOpt = { type: string; label: string; hint: string };
type Me = { name: string; phone: string; email: string; address: string; town: string } | null;
const field = "min-h-11 w-full rounded-xl border border-edge bg-card px-3 text-base focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";

/** `hero` is the green banner's text and chips: step 1 (emergency or quote) sits on the banner itself. */
export function FindFlow({ towns, jobTypes, me, hero }: { towns: string[]; jobTypes: JobOpt[]; me: Me; hero?: React.ReactNode }) {
  const router = useRouter();
  const [kind, setKind] = useState<"emergency" | "quote" | null>(null);
  const [jobType, setJobType] = useState("");
  const [town, setTown] = useState(me?.town ?? "");
  const [address, setAddress] = useState(me?.address ?? "");
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [sending, setSending] = useState("");
  const [matches, setMatches] = useState<RooferMatch[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [contact, setContact] = useState({ name: me?.name ?? "", phone: me?.phone ?? "", email: me?.email ?? "" });
  const [ticks, setTicks] = useState({ privacy: false, contact: false, marketing: false });
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const max = 3;
  // The request is an immersive full-screen flow: choosing Emergency / A quote opens step 2 straight away, one step at a
  // time (job & place → roofers → your details), with the phone's back button going back a step.
  const [stage, setStage] = useState<1 | 2 | 3 | 4>(1);
  const pane = useRef<HTMLDivElement>(null);
  const go = (n: 1 | 2 | 3 | 4) => {
    if (n > stage) history.pushState({ rlStep: n }, "");
    setStage(n);
  };
  useEffect(() => {
    const back = (e: PopStateEvent) => setStage((e.state?.rlStep as 1 | 2 | 3 | 4) ?? 1);
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, []);
  useEffect(() => {
    pane.current?.scrollTo({ top: 0 });
    if (stage === 1) return;
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden"; // the page behind stays still
    return () => { document.body.style.overflow = was; };
  }, [stage]);
  const backStep = () => (stage > 1 ? history.back() : undefined);

  const search = () => start(async () => {
    setErr("");
    if (!kind || !jobType || !town) { setErr("Choose emergency or quote, the job and your town first."); return; }
    const m = await findRoofers(town, kind);
    setMatches(m);
    setPicked([]); // the homeowner chooses; the best matches are only highlighted
    go(3);
  });
  const send = () => start(async () => {
    setErr("");
    const r = await submitRequest({ kind: kind!, jobType, town, address, description, ...contact, ...ticks, rooferIds: picked });
    if (r.ok && r.id) {
      // Photos go up one after another once the request exists; a failed one doesn't lose the request
      let failed = 0;
      if (photos.length) {
        setSending(`Sending photos 0 of ${photos.length}…`);
        failed = await sendPhotos(r.id, photos, (d) => setSending(`Sending photos ${d} of ${photos.length}…`));
      }
      router.push(`/find/r/${r.id}${failed ? `?photos=${failed}` : ""}`);
    }
    else if (!r.ok) setErr(r.error);
  });
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= max ? p : [...p, id]));

  return (
    <div className="space-y-5">
      {/* Step 1, on the green banner: two glass boxes with a gold light running round their edges */}
      <section className="hero rise px-5 py-6 sm:px-8 sm:py-8">
        {hero}
        <h2 className="relative z-[1] mt-6 text-lg font-bold tracking-tight text-white">1. What do you need?</h2>
        <div className="relative z-[1] mt-3 grid gap-3 sm:grid-cols-2">
          {([["emergency", "Emergency", "Leak, storm damage or something unsafe — the nearest roofer with a free crew comes out first.", AlertTriangle], ["quote", "A quote", "Book a survey with up to 3 verified local roofers and compare their quotes.", ClipboardList]] as const).map(([k, title, text, Icon]) => (
            <button key={k} type="button" onClick={() => { setKind(k); go(2); }} aria-pressed={kind === k} aria-label={`${title}: ${text}`}
              className={`gold-glow ${k === "quote" ? "gold-glow-2" : ""} flex items-start gap-3 rounded-2xl p-4 text-left text-white ${kind === k ? (k === "emergency" ? "gold-on bg-red-600/45" : "gold-on bg-white/20") : "bg-black/25 hover:bg-black/35"}`}>
              <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${k === "emergency" ? "bg-red-500/90 text-white" : "bg-white/90 text-brand"}`}><Icon size={20} aria-hidden /></span>
              <span><b className="block text-base">{title}</b><span className="text-sm text-white/85">{text}</span></span>
            </button>
          ))}
        </div>
      </section>

      {stage > 1 && kind && (
      <div ref={pane} className={`flow-pane fixed inset-0 z-[52] overflow-y-auto overscroll-contain ${kind === "emergency" ? "flow-emergency" : "flow-quote"}`} role="dialog" aria-modal="true" aria-label={kind === "emergency" ? "Emergency request" : "Quote request"}>
        <div className="sticky top-0 z-10 border-b border-white/15 bg-black/20 backdrop-blur-md">
          <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3 text-white">
            <button type="button" onClick={backStep} className="grid size-11 shrink-0 place-items-center rounded-full bg-white/15 hover:bg-white/25" aria-label="Back"><ArrowLeft size={20} aria-hidden /></button>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/75">{kind === "emergency" ? "Emergency request" : "Quote request"} · step {stage - 1} of 3</p>
              <p className="truncate text-base font-bold">{stage === 2 ? "The job and where it is" : stage === 3 ? "Choose your roofers" : "Your details"}</p>
            </div>
          </div>
          <div className="mx-auto flex max-w-3xl gap-1.5 px-4 pb-3" aria-hidden>
            {[2, 3, 4].map((n) => <span key={n} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${n <= stage ? "bg-[#f5d27a]" : "bg-white/20"}`} />)}
          </div>
        </div>
        <div key={stage} className="flow-step mx-auto max-w-3xl space-y-5 px-4 pb-28 pt-5">
      {stage === 2 && (
      <section className="surface p-4 sm:p-5">
        <h2 className="sr-only">The job and where it is</h2>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {jobTypes.map((j) => (
            <button key={j.type} type="button" onClick={() => setJobType(j.type)} aria-pressed={jobType === j.type}
              className={`min-h-12 rounded-xl border px-3 py-2 text-left text-sm font-semibold transition ${jobType === j.type ? "border-brand bg-brand text-white" : "border-edge bg-card hover:border-brand"}`}>
              {j.label}<span className={`mt-0.5 block text-xs font-normal leading-snug ${jobType === j.type ? "text-white/85" : "text-mute"}`}>{j.hint}</span>
            </button>
          ))}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold">Town<select value={town} onChange={(e) => setTown(e.target.value)} className={`${field} mt-1`}><option value="">Choose your town…</option>{towns.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label className="text-sm font-semibold">Property address<input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="House number and street" autoComplete="street-address" className={`${field} mt-1`} /></label>
        </div>
        <label className="mt-3 block text-sm font-semibold">What&apos;s happening? <span className="font-normal text-mute">(optional)</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} maxLength={1200} placeholder="e.g. Water coming through the bedroom ceiling after last night's wind; a few slates missing at the front." className={`${field} mt-1 py-2`} />
        </label>
        <div className="mt-3">
          <p className="text-sm font-semibold">Photos of the problem <span className="font-normal text-mute">(optional — helps the roofer see what they&apos;re coming to)</span></p>
          <div className="mt-1.5"><PhotoPicker photos={photos} onChange={setPhotos} max={MAX_REQUEST_PHOTOS} disabled={!!sending} /></div>
        </div>
        <button type="button" data-guide={!kind ? "Start with step 1: is it an emergency or a quote?" : !jobType ? "Pick the type of job" : !town ? "Choose your town" : "Tap “Show verified roofers near me”"} data-guide-p="2" disabled={pending} onClick={search} className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-base font-semibold text-white disabled:opacity-60 sm:w-auto">
          <MapPin size={18} aria-hidden />{pending && !matches ? "Finding roofers…" : "Show verified roofers near me"}
        </button>
        {err && <p className="mt-2 text-sm font-semibold text-bad">{err}</p>}
      </section>
      )}

      {/* Step 3 */}
      {stage === 3 && matches && (
        <section id="roofers" className="surface p-4 sm:p-5">
          <h2 className="sr-only">Choose your roofers</h2>
          <p className="mt-1 text-sm text-mute">{kind === "emergency" ? "Sorted by who can get a crew to you soonest. The first to accept comes out; the others are told it's taken." : "Sorted by distance, availability and track record. Pick up to 3 — each books a free survey and quotes."}</p>
          {matches.length ? (
            <ul className="mt-3 space-y-2.5">
              {matches.map((m, i) => {
                const on = picked.includes(m.rooferId);
                const recommended = i < 3;
                return (
                  <li key={m.rooferId} className="rise" style={{ "--i": i } as React.CSSProperties}>
                    <label className={`lift flex cursor-pointer flex-wrap items-start gap-3 rounded-2xl border p-3.5 ${on ? "border-brand bg-brand-tint/70 ring-2 ring-brand/40" : recommended ? "border-brand/50 bg-brand-tint/25" : "border-edge bg-card"}`}>
                      <input type="checkbox" checked={on} onChange={() => toggle(m.rooferId)} className="mt-1 size-5 accent-[var(--color-brand)]" aria-label={`Choose ${m.name}`} />
                      <CompanyMark org={m} height={40} />
                      <span className="min-w-0 flex-1 basis-52">
                        <span className="flex flex-wrap items-center gap-2"><b>{m.name.replace(" (demo)", "")}</b>{i === 0 ? <span className="rounded-full bg-good-tint px-2 py-0.5 text-xs font-bold text-good">Best match</span> : recommended ? <span className="rounded-full bg-brand-tint px-2 py-0.5 text-xs font-bold text-brand">Recommended</span> : null}
                          {on && <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-white">✓ Chosen</span>}</span>
                        <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-mute">
                          <span className="inline-flex items-center gap-1"><MapPin size={14} aria-hidden />{m.town}{m.miles != null ? ` · ${m.miles < 1 ? "under 1" : Math.round(m.miles)} mi` : ""}</span>
                          {m.driveMins != null && <span className="inline-flex items-center gap-1"><Timer size={14} aria-hidden />~{m.driveMins} min away</span>}
                          <span className={`inline-flex items-center gap-1 font-semibold ${m.freeLabel === "Today" || m.freeLabel === "Tomorrow" ? "text-good" : ""}`}><CalendarClock size={14} aria-hidden />Free crew: {m.freeLabel}</span>
                        </span>
                        <span className="mt-1.5 flex flex-wrap gap-1.5 text-xs font-semibold">
                          <span className="inline-flex items-center gap-1 rounded-full bg-brand-tint px-2 py-0.5 text-brand"><BadgeCheck size={13} aria-hidden />{m.jobsDone} jobs finished on the network</span>
                          {m.guarantees > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-brand-tint px-2 py-0.5 text-brand"><ShieldCheck size={13} aria-hidden />{m.guarantees} guarantees issued</span>}
                          {m.safetyKept && <span className="inline-flex items-center gap-1 rounded-full bg-brand-tint px-2 py-0.5 text-brand"><HardHat size={13} aria-hidden />Safety records kept</span>}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          ) : <p className="mt-3 text-sm text-mute">No verified roofers cover {town} yet. Try a nearby town.</p>}
          <p className={`mt-2 text-sm ${picked.length ? "text-mute" : "font-semibold text-brand"}`}>{picked.length ? `${picked.length} of up to ${max} chosen.` : `Tap the roofers you'd like — up to ${max}. The highlighted ones are our best matches.`}</p>
          {matches.length > 0 && <button type="button" disabled={!picked.length} onClick={() => go(4)} className="mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand px-4 text-base font-semibold text-white disabled:opacity-60 sm:w-auto">{picked.length ? "Next: your details →" : "Choose at least one roofer"}</button>}
        </section>
      )}

      {/* Step 4 */}
      {stage === 4 && matches && matches.length > 0 && (
        <section className="surface p-4 sm:p-5">
          <h2 className="sr-only">Your details</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-semibold">Name<input value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} autoComplete="name" className={`${field} mt-1`} /></label>
            <label className="text-sm font-semibold">Phone<input value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} type="tel" autoComplete="tel" className={`${field} mt-1`} /></label>
            <label className="text-sm font-semibold">Email <span className="font-normal text-mute">(optional)</span><input value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} type="email" autoComplete="email" className={`${field} mt-1`} /></label>
          </div>
          <div className="mt-3 space-y-2 text-sm">
            <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5"><input type="checkbox" checked={ticks.privacy} onChange={(e) => setTicks({ ...ticks, privacy: e.target.checked })} className="mt-0.5 size-5 shrink-0" /><span>I&apos;ve read the <a href="/legal" target="_blank" className="font-semibold text-brand underline">privacy notice</a>. <span className="text-bad">Required</span></span></label>
            <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5"><input type="checkbox" checked={ticks.contact} onChange={(e) => setTicks({ ...ticks, contact: e.target.checked })} className="mt-0.5 size-5 shrink-0" /><span>Send my details and this request to the roofers I chose so they can contact me about it. <span className="text-bad">Required</span></span></label>
            <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5"><input type="checkbox" checked={ticks.marketing} onChange={(e) => setTicks({ ...ticks, marketing: e.target.checked })} className="mt-0.5 size-5 shrink-0" /><span>Yearly roof-check reminders and storm warnings (optional — you can stop them any time).</span></label>
          </div>
          {err && <p className="mt-2 text-sm font-semibold text-bad">{err}</p>}
          <button type="button" data-guide={!picked.length ? "Tick the roofers you'd like (the best matches are highlighted)" : "Add your details, tick the two boxes, then send"} data-guide-p="3" disabled={pending || !!sending || !picked.length} onClick={send} className={`mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-xl px-4 text-base font-bold text-white disabled:opacity-60 sm:w-auto ${kind === "emergency" ? "bg-red-600" : "bg-brand"}`}>
            {sending || (pending ? "Sending…" : null) || (!picked.length ? "Choose at least one roofer above" : kind === "emergency" ? `Send emergency request to ${picked.length} roofer${picked.length === 1 ? "" : "s"}` : `Request quotes from ${picked.length} roofer${picked.length === 1 ? "" : "s"}`)}
          </button>
          <p className="mt-2 text-xs text-mute">Free for you. Your details only go to the roofers you chose.</p>
        </section>
      )}
        </div>
      </div>
      )}
    </div>
  );
}
