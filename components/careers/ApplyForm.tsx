"use client";
// The application, in three short steps on a phone: about you → what you're after → your pitch (with a live preview of
// exactly how roofing companies will see you). A CV is required for a new application. Also used to edit an application
// later (the CV is changed on the applicant's own page).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { applyNow, updateApplication } from "@/lib/biz/recruit-actions";
import { AGES, EXPERIENCE, HOURS, ROLES, SKILLS, START, TICKETS, TRAVEL } from "@/lib/biz/recruit-labels";
import type { Applicant } from "@/lib/types";
import { ApplicantCard, ROLE_LOOK } from "./ApplicantCard";
import { CvPicker } from "./CvPicker";

type V = Pick<Applicant, "name" | "phone" | "email" | "town" | "ageBand" | "role" | "experience" | "skills" | "tickets" | "hours" | "start" | "travel" | "about" | "showPhone">;
const BLANK: V = { name: "", phone: "", email: "", town: "", ageBand: "18-24", role: "apprentice", experience: "none", skills: [], tickets: [], hours: "full", start: "now", travel: 20, about: "", showPhone: false };
const STEPS = ["About you", "What you're after", "Your pitch"] as const;
const ROLE_BLURB: Record<Applicant["role"], string> = {
  apprentice: "New to roofing and want to learn the trade properly.",
  labourer: "Ready to work on site, carry, fetch and learn.",
  roofer: "You already know your way round a roof.",
};

const box = "min-h-12 w-full rounded-xl border border-slate-400 bg-white px-3.5 text-base focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
const lab = "mb-1 block text-sm font-semibold";

function Chips<K extends string>({ label, options, value, onChange, multi = false }: { label: string; options: Record<K, string>; value: K | K[]; onChange: (v: K | K[]) => void; multi?: boolean }) {
  const on = (k: K) => (multi ? (value as K[]).includes(k) : value === k);
  const toggle = (k: K) => onChange(multi ? (on(k) ? (value as K[]).filter((x) => x !== k) : [...(value as K[]), k]) : k);
  return (
    <fieldset className="mt-4">
      <legend className={lab}>{label}</legend>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(options) as K[]).map((k) => (
          <button key={k} type="button" role={multi ? "checkbox" : "radio"} aria-checked={on(k)} onClick={() => toggle(k)}
            className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition ${on(k) ? "bg-brand text-white shadow-sm" : "border border-edge bg-white text-ink hover:border-brand"}`}>
            {on(k) && multi ? "✓ " : ""}{options[k]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function ApplyForm({ towns, initial, mode = "new", hasCv = false }: { towns: string[]; initial?: V; mode?: "new" | "edit"; hasCv?: boolean }) {
  const [v, setV] = useState<V>(initial ?? BLANK);
  const [cv, setCv] = useState<File | null>(null);
  const [step, setStep] = useState(0);
  const [over16, setOver16] = useState(mode === "edit");
  const [consent, setConsent] = useState(mode === "edit");
  const [trap, setTrap] = useState("");
  const [err, setErr] = useState<{ text: string; field?: string } | null>(null);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof V>(k: K, val: V[K]) => { setV((x) => ({ ...x, [k]: val })); setErr(null); };

  // Each step checks its own boxes before moving on (the server checks everything again)
  const problem = (s: number): { text: string; field: string } | null => {
    if (s === 0) {
      if (!/\S+\s+\S+/.test(v.name.trim())) return { text: "Enter your first and last name.", field: "name" };
      if (!/^(\+44|0)7\d{9}$/.test(v.phone.replace(/[^\d+]/g, ""))) return { text: "Enter a UK mobile number, like 07700 900123.", field: "phone" };
      if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) return { text: "Check your email address, or leave it empty.", field: "email" };
      if (v.town.trim().length < 2) return { text: "Pick your town.", field: "town" };
    }
    if (s === 2 && mode === "new" && !cv) return { text: "Add your CV: a PDF, a Word document or a photo of it.", field: "cv" };
    if (s === 2 && v.about.trim().length < 20) return { text: "Write a few lines about yourself (at least 20 characters).", field: "about" };
    return null;
  };
  const next = () => { const p = problem(step); if (p) setErr(p); else { setErr(null); setStep((x) => Math.min(2, x + 1)); window.scrollTo({ top: 0, behavior: "smooth" }); } };
  const submit = () => {
    const p = problem(0) ?? problem(2);
    if (p) { setErr(p); setStep(p.field === "about" || p.field === "cv" ? 2 : 0); return; }
    if (mode === "new" && !over16) { setErr({ text: "You need to be 16 or over to apply.", field: "over16" }); return; }
    if (mode === "new" && !consent) { setErr({ text: "Tick the box to share your application with roofing companies.", field: "consent" }); return; }
    start(async () => {
      setErr(null); setNote("");
      let r;
      if (mode === "new") {
        const fd = new FormData();
        fd.append("data", JSON.stringify({ ...v, over16, consent, website: trap }));
        if (cv) fd.append("cv", cv, cv.name);
        r = await applyNow(fd);
      } else r = await updateApplication(v);
      if (!r.ok) { setErr({ text: r.error, field: r.field }); if (["name", "phone", "email", "town"].includes(r.field ?? "")) setStep(0); return; }
      if (mode === "new") router.push("/careers/me?welcome=1");
      else { setNote("Saved. Roofing companies see the new version straight away."); router.refresh(); }
    });
  };
  const bad = (f: string) => (err?.field === f ? "border-bad ring-2 ring-bad/30" : "");

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <form className="surface p-5 sm:p-7" onSubmit={(e) => { e.preventDefault(); if (step < 2) next(); else submit(); }} noValidate>
        <ol className="mb-5 grid grid-cols-3 gap-2" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button type="button" onClick={() => { if (i <= step || !problem(step)) setStep(i); }} aria-current={i === step ? "step" : undefined} className="w-full text-left">
                <span className={`block h-1.5 rounded-full transition-colors ${i <= step ? "bg-brand" : "bg-slate-200"}`} />
                <span className={`mt-1.5 block text-xs font-semibold ${i === step ? "text-ink" : "text-mute"}`}>{i + 1}. {s}</span>
              </button>
            </li>
          ))}
        </ol>

        {step === 0 && (
          <div className="space-y-4">
            <div><label className={lab} htmlFor="ap-name">Your name</label><input id="ap-name" className={`${box} ${bad("name")}`} value={v.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" maxLength={60} /></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className={lab} htmlFor="ap-phone">Mobile</label><input id="ap-phone" className={`${box} ${bad("phone")}`} value={v.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" autoComplete="tel" placeholder="07700 900123" maxLength={16} /></div>
              <div><label className={lab} htmlFor="ap-email">Email <span className="font-normal text-mute">(optional)</span></label><input id="ap-email" className={`${box} ${bad("email")}`} value={v.email} onChange={(e) => set("email", e.target.value)} inputMode="email" autoComplete="email" maxLength={120} /></div>
            </div>
            <div>
              <label className={lab} htmlFor="ap-town">Town you live in</label>
              <input id="ap-town" list="ap-towns" className={`${box} ${bad("town")}`} value={v.town} onChange={(e) => set("town", e.target.value)} autoComplete="address-level2" maxLength={60} placeholder="Start typing, e.g. Dumfries" />
              <datalist id="ap-towns">{towns.map((t) => <option key={t} value={t} />)}</datalist>
            </div>
            <Chips label="Age" options={AGES} value={v.ageBand} onChange={(x) => set("ageBand", x as V["ageBand"])} />
          </div>
        )}

        {step === 1 && (
          <div>
            <fieldset>
              <legend className={lab}>What are you looking for?</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {(Object.keys(ROLES) as V["role"][]).map((k) => {
                  const L = ROLE_LOOK[k]; const I = L.icon; const on = v.role === k;
                  return (
                    <button key={k} type="button" role="radio" aria-checked={on} onClick={() => set("role", k)}
                      className={`flex flex-col items-start gap-1 rounded-2xl border-2 p-3.5 text-left transition ${on ? "border-brand bg-brand-tint shadow-sm" : "border-edge bg-white hover:border-brand/60"}`}>
                      <span aria-hidden className="grid size-9 place-items-center rounded-xl text-white" style={{ background: L.grad }}><I size={18} /></span>
                      <b>{ROLES[k]}</b>
                      <span className="text-xs text-mute">{ROLE_BLURB[k]}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <Chips label="Roofing experience" options={EXPERIENCE} value={v.experience} onChange={(x) => set("experience", x as V["experience"])} />
            <Chips label="Anything you've done? Tick all that apply" options={SKILLS} value={v.skills as (keyof typeof SKILLS)[]} onChange={(x) => set("skills", x as string[])} multi />
            <Chips label="Cards, tickets and transport" options={TICKETS} value={v.tickets as (keyof typeof TICKETS)[]} onChange={(x) => set("tickets", x as string[])} multi />
            <Chips label="Hours" options={HOURS} value={v.hours} onChange={(x) => set("hours", x as V["hours"])} />
            <Chips label="When can you start?" options={START} value={v.start} onChange={(x) => set("start", x as V["start"])} />
            <Chips label="How far will you travel to work?" options={Object.fromEntries(TRAVEL.map((m) => [String(m), `Up to ${m} miles`])) as Record<string, string>} value={String(v.travel)} onChange={(x) => set("travel", Number(x))} />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            {mode === "new" && (
              <CvPicker value={cv} onChange={(f) => { setCv(f); setErr(null); }} error={err?.field === "cv"}
                hint="Roofing company owners open it to see your background: jobs, school, training. No CV? A photo of a handwritten one is fine." />
            )}
            <div>
              <label className={lab} htmlFor="ap-about">In your own words: why roofing, and why you?</label>
              <p className="mb-2 text-sm text-mute">This goes on your card, so companies read it first. Any experience counts: helping family, DIY, sport, other jobs. Say what you&apos;re good at and what you want to learn.</p>
              <textarea id="ap-about" className={`${box} min-h-36 py-3 ${bad("about")}`} value={v.about} onChange={(e) => set("about", e.target.value)} maxLength={600} rows={6} />
              <p className={`mt-1 text-right text-xs ${v.about.trim().length < 20 ? "text-mute" : "text-good"}`}>{v.about.trim().length} / 600</p>
            </div>
            <label className="flex items-start gap-3 rounded-xl border border-edge p-3">
              <input type="checkbox" className="mt-1 size-5 accent-[color:var(--color-brand)]" checked={v.showPhone} onChange={(e) => set("showPhone", e.target.checked)} />
              <span className="text-sm"><b>Let companies phone me.</b> <span className="text-mute">If you leave this off, your number stays private and they message you through here. We text you when they do.</span></span>
            </label>
            {mode === "new" && (
              <>
                <label className={`flex items-start gap-3 rounded-xl border p-3 ${err?.field === "over16" ? "border-bad" : "border-edge"}`}>
                  <input type="checkbox" className="mt-1 size-5 accent-[color:var(--color-brand)]" checked={over16} onChange={(e) => { setOver16(e.target.checked); setErr(null); }} />
                  <span className="text-sm"><b>I&apos;m 16 or over.</b></span>
                </label>
                <label className={`flex items-start gap-3 rounded-xl border p-3 ${err?.field === "consent" ? "border-bad" : "border-edge"}`}>
                  <input type="checkbox" className="mt-1 size-5 accent-[color:var(--color-brand)]" checked={consent} onChange={(e) => { setConsent(e.target.checked); setErr(null); }} />
                  <span className="text-sm"><b>Share my application with roofing companies on the D&amp;G Roof Network.</b> <span className="text-mute">They see what&apos;s in the preview, plus my full name and my CV when they open it, and can message me. It stays up for 90 days. I can change it, hide it or delete it at any time. See <a href="/legal" className="underline">Legal &amp; privacy</a>.</span></span>
                </label>
                <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden"><label>Website <input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label></div>
              </>
            )}
          </div>
        )}

        {err && <p role="alert" className="mt-4 rounded-lg bg-bad-tint px-3 py-2 text-sm font-medium text-bad">{err.text}</p>}
        {note && <p role="status" className="mt-4 rounded-lg bg-good-tint px-3 py-2 text-sm font-medium text-good">{note}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {step > 0 && <button type="button" onClick={() => setStep((x) => x - 1)} className="inline-flex min-h-12 items-center rounded-full border border-edge bg-white px-5 font-semibold">Back</button>}
          {step < 2 ? (
            <button type="submit" className="ml-auto inline-flex min-h-12 items-center gap-2 rounded-full bg-brand px-6 font-semibold text-white shadow-sm">Next <ArrowRight size={18} aria-hidden /></button>
          ) : (
            <button type="submit" disabled={pending} className="ml-auto inline-flex min-h-12 items-center gap-2 rounded-full bg-brand px-6 font-semibold text-white shadow-sm disabled:opacity-60">{pending ? "Sending…" : mode === "new" ? "Put me on the network" : "Save changes"} {!pending && <ArrowRight size={18} aria-hidden />}</button>
          )}
          {mode === "edit" && step < 2 && <button type="button" onClick={submit} disabled={pending} className="inline-flex min-h-12 items-center rounded-full border border-edge bg-white px-5 font-semibold">Save now</button>}
        </div>
      </form>

      <aside className="lg:sticky lg:top-24 lg:self-start" aria-label="Preview">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-mute">How roofing companies see you</p>
        <ApplicantCard a={{ ...v, town: v.town.trim() }} isNew clamp={false} cv={mode === "new" ? !!cv : hasCv} />
        <p className="mt-2 text-xs text-mute">They see your full name and your CV when they open your application. {v.showPhone ? "Your mobile is shown to them." : "Your mobile and email stay private (unless they're on your CV)."}</p>
      </aside>
    </div>
  );
}
