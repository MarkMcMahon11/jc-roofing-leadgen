"use client";
// "Join the network" form for roofing companies (/start). One short page on a phone; the server checks everything again.
import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { requestToJoin } from "@/lib/biz/join-actions";
import { openCompany } from "@/lib/actions";
import { BRAND_COLOURS } from "@/lib/biz/join-labels";
import { COVER_OPTIONS } from "@/lib/biz/protections";

type Supplier = { id: string; name: string; town: string };
const box = "min-h-12 w-full rounded-xl border border-slate-400 bg-white px-3.5 text-base text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
const lab = "mb-1 block text-sm font-semibold";
const hintCls = "mt-1 text-xs text-mute";

export function JoinForm({ suppliers, demo }: { suppliers: Supplier[]; demo: boolean }) {
  const [v, setV] = useState({ company: "", town: "", areas: "DG", owner: "", phone: "", email: "", color: Object.keys(BRAND_COLOURS)[0], note: "", insurer: "", cover: "", expires: "" });
  const [sups, setSups] = useState<string[]>([]);
  const [consent, setConsent] = useState(false);
  const [trap, setTrap] = useState("");
  const [err, setErr] = useState<{ text: string; field?: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const doneRef = useRef<HTMLElement>(null);
  useEffect(() => { if (done) doneRef.current?.scrollIntoView({ block: "start" }); }, [done]);
  const set = (k: keyof typeof v, val: string) => { setV((x) => ({ ...x, [k]: val })); setErr(null); };
  const bad = (f: string) => err?.field === f;
  const field = (k: "company" | "town" | "areas" | "owner" | "phone" | "email", label: string, opts: { hint?: string; type?: string; auto?: string; mode?: "tel" | "email" | "text" } = {}) => (
    <div className="mt-4">
      <label htmlFor={`j-${k}`} className={lab}>{label}</label>
      <input id={`j-${k}`} className={`${box} ${bad(k) ? "border-bad ring-2 ring-bad/30" : ""}`} value={v[k]} onChange={(e) => set(k, e.target.value)}
        type={opts.type ?? "text"} inputMode={opts.mode} autoComplete={opts.auto} aria-invalid={bad(k) || undefined} aria-describedby={opts.hint ? `j-${k}-hint` : undefined} />
      {opts.hint && <p id={`j-${k}-hint`} className={hintCls}>{opts.hint}</p>}
    </div>
  );

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!consent) { setErr({ text: "Tick the box to say you run this company and agree to us keeping these details.", field: "consent" }); return; }
    start(async () => {
      const r = await requestToJoin({ ...v, suppliers: sups, consent, website: trap });
      if (r.ok) { setDone(r.masked); return; }
      setErr({ text: r.error, field: r.field });
      document.getElementById(`j-${r.field}`)?.focus();
    });
  }

  if (done) {
    return (
      <section ref={doneRef} tabIndex={-1} className="surface scroll-mt-24 p-6 outline-none" role="status">
        <CheckCircle2 size={36} className="text-good" aria-hidden />
        <h2 className="mt-2 text-2xl font-bold">Thanks {v.owner.trim().split(/\s+/)[0]}, we&apos;ve got your request</h2>
        <p className="mt-2 text-[15px]">We check every company before it goes on the network, so homeowners know every roofer here is real. We&apos;ll text {done} when {v.company.trim()} is ready. Then you sign in with that mobile.</p>
        {demo && (
          <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
            <p className="text-sm font-semibold">Demo: nothing is texted. Check the request yourself as the system owner:</p>
            <form action={openCompany.bind(null, "rooflink")} className="mt-3">
              <button className="inline-flex min-h-12 items-center gap-2 rounded-full bg-amber-900 px-5 font-semibold text-amber-50">Open the system owner <ArrowRight size={18} aria-hidden /></button>
            </form>
          </div>
        )}
      </section>
    );
  }

  const short = v.company.trim().replace(/\s+(ltd\.?|limited|llp)$/i, "") || "Your company";
  return (
    <form onSubmit={submit} noValidate className="surface p-5 sm:p-6">
      <h3 className="text-lg font-bold">Your company</h3>
      {field("company", "Company name", { auto: "organization" })}
      {field("town", "Town you work from", { auto: "address-level2" })}
      {field("areas", "Postcode areas you cover", { hint: "The letters at the start of a postcode, like DG or CA. Separate them with commas." })}

      <fieldset className="mt-4">
        <legend className={lab}>Your colour</legend>
        <p className={hintCls}>For the top of your screens and your quote page. You can add your logo once you&apos;re in.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {Object.entries(BRAND_COLOURS).map(([hex, name]) => (
            <label key={hex} className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm font-semibold ${v.color === hex ? "border-ink ring-2 ring-ink/20" : "border-edge"}`}>
              <input type="radio" name="color" value={hex} checked={v.color === hex} onChange={() => set("color", hex)} className="sr-only" />
              <span aria-hidden className="size-5 rounded-full" style={{ background: hex }} />{name}
            </label>
          ))}
        </div>
        <div aria-hidden className="mt-3 flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-white" style={{ background: v.color }}>
          <span className="grid size-8 place-items-center rounded-lg bg-white/20 text-sm font-bold">{short.slice(0, 2).toUpperCase()}</span>
          <b className="truncate">{short}</b>
        </div>
      </fieldset>

      {suppliers.length > 0 && (
        <fieldset className="mt-4">
          <legend className={lab}>Suppliers on the network you have an account with</legend>
          <p className={hintCls}>Optional. You can order from them in the app straight away.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {suppliers.map((s) => {
              const on = sups.includes(s.id);
              return (
                <button key={s.id} type="button" role="checkbox" aria-checked={on} onClick={() => setSups((x) => (on ? x.filter((y) => y !== s.id) : [...x, s.id]))}
                  className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition ${on ? "bg-brand text-white shadow-sm" : "border border-edge bg-white text-ink hover:border-brand"}`}>
                  {on ? "✓ " : ""}{s.name} · {s.town}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      <fieldset className="mt-7">
        <legend className="text-lg font-bold">Public liability insurance</legend>
        <p className={hintCls}>Every roofer on the network is insured. We&apos;ll ask you for a photo of the certificate before you go live.</p>
        <div className="mt-4">
          <label htmlFor="j-insurer" className={lab}>Insurer</label>
          <input id="j-insurer" className={`${box} ${bad("insurer") ? "border-bad ring-2 ring-bad/30" : ""}`} value={v.insurer} onChange={(e) => set("insurer", e.target.value)} aria-invalid={bad("insurer") || undefined} />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="j-cover" className={lab}>Cover</label>
            <select id="j-cover" className={`${box} ${bad("cover") ? "border-bad ring-2 ring-bad/30" : ""}`} value={v.cover} onChange={(e) => set("cover", e.target.value)} aria-invalid={bad("cover") || undefined}>
              <option value="">Pick…</option>
              {COVER_OPTIONS.map((c) => <option key={c} value={c}>£{c} million</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="j-expires" className={lab}>Policy ends</label>
            <input id="j-expires" type="date" className={`${box} ${bad("expires") ? "border-bad ring-2 ring-bad/30" : ""}`} value={v.expires} onChange={(e) => set("expires", e.target.value)} aria-invalid={bad("expires") || undefined} />
          </div>
        </div>
      </fieldset>

      <h3 className="mt-7 text-lg font-bold">You</h3>
      {field("owner", "Your name", { auto: "name" })}
      {field("phone", "Your mobile", { type: "tel", mode: "tel", auto: "tel", hint: "You'll sign in with a code we text to it. It isn't shown to anyone." })}
      {field("email", "Your email", { type: "email", mode: "email", auto: "email" })}
      <div className="mt-4">
        <label htmlFor="j-note" className={lab}>Anything we should know? <span className="font-normal text-mute">(optional)</span></label>
        <textarea id="j-note" rows={3} maxLength={500} className={`${box} py-3`} value={v.note} onChange={(e) => set("note", e.target.value)} placeholder="How many crews, the kind of work you do…" />
      </div>

      <label className={`mt-5 flex items-start gap-3 rounded-xl border p-3 ${bad("consent") ? "border-bad" : "border-edge"}`}>
        <input id="j-consent" type="checkbox" className="mt-1 size-5 accent-[color:var(--color-brand)]" checked={consent} onChange={(e) => { setConsent(e.target.checked); setErr(null); }} />
        <span className="text-sm">I run this company, or have the owner&apos;s permission. The insurance details are true. D&amp;G Roof Network may keep these details to check the company and set up its account. <a href="/legal" className="font-semibold underline">Privacy notice</a></span>
      </label>
      <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden"><label>Website <input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label></div>

      {err && <p role="alert" className="mt-4 rounded-xl bg-bad-tint px-4 py-3 text-sm font-semibold text-bad">{err.text}</p>}
      <button disabled={pending} className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-6 font-semibold text-white disabled:opacity-60 sm:w-auto">
        {pending ? "Sending…" : <>Ask to join <ArrowRight size={18} aria-hidden /></>}
      </button>
    </form>
  );
}
