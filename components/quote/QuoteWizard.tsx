"use client";
// A roofer's instant-quote page (brought over from the original roofer website): six short steps, then a price straight away
// from the roofer's own prices, and a free inspection the customer books themselves. Progress survives a refresh and
// the phone's Back button (kept in this browser tab only).
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Phone } from "lucide-react";
import { pageQuote } from "@/lib/biz/quotepage-actions";
import { HOME, OPTIONS, SERVICE_IDS, SERVICE_INFO, SOLAR_KW, UK_POSTCODE, normalisePhone, validEmail, type ServiceId } from "@/lib/quotepage";
import type { PageEstimate } from "@/lib/types";
import { InspectionPicker } from "./InspectionPicker";
import { RoofBuilder } from "@/components/roof3d/RoofBuilder";

type Mat = { id: string; label: string; blurb: string; colours: string[]; kind: "slate" | "tile" };
export type WizardCfg = { rooferId: string; name: string; short: string; phone: string; towns: string[]; materials: Mat[]; paused: boolean; areas: string[]; days: string[]; taken: string[] };
type Res = { token?: string; estimate: PageEstimate; outOfArea?: boolean };
type D = Record<string, string | boolean | undefined>;
type Saved = { d: D; step: number; result: Res | null; booked: string; key: string };

const STEPS = 6;
const TITLES = ["", "Address", "What you need", "Your home", "Job details", "Timing", "Your details", "Your estimate"];
const LEFT = ["", "About 2 minutes", "About 90 seconds left", "About 70 seconds left", "About 50 seconds left", "About 30 seconds left", "Last step"];
const gbp = (n: number) => `£${n.toLocaleString("en-GB")}`;
const month = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const slot = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const tel = (p: string) => `tel:${p.replace(/[^\d+]/g, "")}`;
const box = "min-h-12 w-full rounded-xl border border-edge bg-card px-3 text-base focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";

const noop = () => () => {};
/** Renders only in the browser (the saved progress lives there), so the server and browser never disagree. */
export function QuoteWizard({ cfg }: { cfg: WizardCfg }) {
  const ready = useSyncExternalStore(noop, () => true, () => false);
  return ready ? <Wizard cfg={cfg} /> : <p role="status" className="py-16 text-center text-mute">Loading…</p>;
}

function Wizard({ cfg }: { cfg: WizardCfg }) {
  const store = `rl-quote-${cfg.rooferId}`;
  const [saved] = useState<Saved | null>(() => {
    try {
      const v = JSON.parse(sessionStorage.getItem(store) ?? "null") as Saved | null;
      if (!v || typeof v.step !== "number" || v.step < 1 || v.step > STEPS + 1) return null;
      if (v.step === STEPS + 1 && !v.result) v.step = STEPS;
      return v;
    } catch { return null; }
  });
  const [step, setStep] = useState(saved?.step ?? 1);
  const [d, setD] = useState<D>({ consent: false, ...(saved?.d ?? {}) });
  const [result, setResult] = useState<Res | null>(saved?.result ?? null);
  const [booked, setBooked] = useState(saved?.booked ?? "");
  const [sentKey, setSentKey] = useState(saved?.key ?? "");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitErr, setSubmitErr] = useState<{ msg: string; field?: string } | null>(null);
  const busyRef = useRef(false);
  const top = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  useEffect(() => {
    history.replaceState({ ...history.state, qStep: step }, "");
    const onPop = (e: PopStateEvent) => { setErrors({}); setSubmitErr(null); setStep(typeof e.state?.qStep === "number" ? e.state.qStep : 1); };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);
  useEffect(() => {
    try {
      const { consent: _c, website: _w, ...rest } = d; // never keep the consent tick or the spam-trap box
      void _c; void _w;
      sessionStorage.setItem(store, JSON.stringify({ d: rest, step, result, booked, key: sentKey } satisfies Saved));
    } catch { /* private browsing: fine */ }
  }, [d, step, result, booked, sentKey, store]);
  // Each step: new tab title, focus on the step's heading for screen readers, back to the top of the page
  useEffect(() => {
    document.title = `${TITLES[step]}${step <= STEPS ? `, step ${step} of ${STEPS}` : ""} – ${cfg.name}`;
    if (first.current) { first.current = false; return; }
    document.querySelector<HTMLElement>("[data-step-heading]")?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: "start" });
  }, [step, cfg.name]);

  const set = (k: string, v: string | boolean | undefined) => setD((p) => ({ ...p, [k]: v }));
  const go = (n: number) => { setErrors({}); setSubmitErr(null); if (n !== step) history.pushState({ ...history.state, qStep: n }, ""); setStep(n); };
  const s = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");
  const svc = d.service as ServiceId | undefined;
  const mat = cfg.materials.find((m) => m.id === d.material);
  const pcOk = UK_POSTCODE.test(s("postcode").trim());
  const detailsReady =
    svc === "roof" ? !!s("material") : svc === "repair" ? !!s("repairIssue") : svc === "flat" ? !!s("flatSize") : svc === "gutters" ? !!s("gutterWork")
    : svc === "chimney" ? !!s("chimneys") && !!s("chimneyScope") : svc === "solar" ? !!s("solarSize") : svc === "other" ? s("notes").trim().length >= 5 : false;

  async function submit() {
    if (busyRef.current) return;
    const errs: Record<string, string> = {};
    if (s("name").trim().length < 2) errs.name = "Please enter your name.";
    if (!normalisePhone(s("phone"))) errs.phone = "Please enter a UK phone number, for example 07700 900123.";
    if (!validEmail(s("email").trim())) errs.email = "Please enter a valid email address.";
    if (!d.consent) errs.consent = "Please tick the box so we can contact you.";
    setErrors(errs);
    const bad = ["name", "phone", "email", "consent"].find((k) => errs[k]);
    if (bad) { document.getElementById(`f-${bad}`)?.focus(); return; }
    // Nothing changed since the last price (they pressed Back then Next): show it again, don't send another lead
    const { consent: _c, website: _w, ...rest } = d;
    void _c; void _w;
    const key = JSON.stringify(rest);
    if (result && key === sentKey) { go(STEPS + 1); return; }
    busyRef.current = true; setBusy(true); setSubmitErr(null);
    try {
      const r = await pageQuote(cfg.rooferId, { ...d, consent: d.consent === true });
      if (!r.ok) {
        setSubmitErr({ msg: r.error, field: r.field });
        if (r.field && ["name", "phone", "email"].includes(r.field)) setErrors({ [r.field]: r.error });
        return;
      }
      setResult({ token: r.token, estimate: r.estimate, outOfArea: r.outOfArea });
      setSentKey(key); setBooked("");
      go(STEPS + 1);
    } catch {
      setSubmitErr({ msg: `We couldn't reach our server. Please check your connection and try again, ${cfg.phone ? `or call ${cfg.short} on ${cfg.phone}` : "or try again in a few minutes"}.` });
    } finally { busyRef.current = false; setBusy(false); }
  }

  function startAgain() {
    try { sessionStorage.removeItem(store); } catch { /* ignore */ }
    setD({ consent: false }); setResult(null); setBooked(""); setSentKey(""); setErrors({}); setSubmitErr(null);
    go(1);
  }

  const choices = (k: keyof typeof OPTIONS, labelId: string) => (
    <div role="radiogroup" aria-labelledby={labelId} className="space-y-2">
      {(OPTIONS[k] as readonly (readonly [string, string])[]).map(([v, l]) => <Opt key={v} label={l} on={d[k] === v} onClick={() => set(k, v)} />)}
    </div>
  );
  const e = result?.estimate;

  return (
    <div ref={top} style={{ scrollMarginTop: 72 }}>
      <p role="status" className="sr-only">{step <= STEPS ? `Step ${step} of ${STEPS}: ${TITLES[step]}` : TITLES[step]}</p>
      {step === 1 && (
        <div className="mb-4">
          <h1 className="text-[1.5rem] font-bold leading-tight tracking-tight">Get your roof price in 2 minutes</h1>
          <p className="mt-1 text-[0.9375rem] leading-snug text-mute">From {cfg.name}, using our own prices. No phone call needed, and you can book a free inspection straight away.</p>
        </div>
      )}
      {step <= STEPS && (
        <div className="mb-4" aria-hidden>
          <div className="mb-1 flex justify-between text-xs text-mute"><span>Step {step} of {STEPS}</span><span>{LEFT[step]}</span></div>
          <div className="h-1.5 rounded-full bg-edge/70"><div className="h-1.5 rounded-full bg-brand transition-all duration-300" style={{ width: `${(step / STEPS) * 100}%` }} /></div>
        </div>
      )}
      {cfg.paused && step === 1 && <p className="mb-4 rounded-xl bg-warn-tint p-3 text-sm text-warn">We&apos;re fully booked right now, but you can still get a price and join our waiting list.</p>}

      {step === 1 && (
        <section>
          <Q first id="q-addr">What&apos;s the address of the property?</Q>
          <div className="space-y-2.5">
            <Field id="f-address" label="House number and street" autoComplete="street-address" value={s("address")} onChange={(v) => set("address", v)} />
            <Field id="f-postcode" label="Postcode" placeholder="e.g. DG1 3QX" autoComplete="postal-code" upper value={s("postcode")} onChange={(v) => set("postcode", v)}
              error={s("postcode") && !pcOk ? "That doesn't look like a UK postcode. Please check it." : undefined} />
            <div>
              <label htmlFor="f-town" className="mb-1 block text-sm font-medium">Nearest town</label>
              <select id="f-town" className={box} value={s("town")} onChange={(ev) => set("town", ev.target.value)}>
                <option value="">Choose…</option>
                {cfg.towns.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
          </div>
          <Bar><Next disabled={!s("address").trim() || !pcOk || !s("town")} onClick={() => go(2)} /></Bar>
        </section>
      )}

      {step === 2 && (
        <section>
          <Q first id="q-svc">What do you need?</Q>
          <div role="radiogroup" aria-labelledby="q-svc" className="space-y-2">
            {SERVICE_IDS.map((id) => <Opt key={id} label={SERVICE_INFO[id].label} sub={SERVICE_INFO[id].blurb} on={d.service === id} onClick={() => set("service", id)} />)}
          </div>
          <Bar><Back onClick={() => go(1)} /><Next disabled={!d.service} onClick={() => go(3)} /></Bar>
        </section>
      )}

      {step === 3 && (
        <section>
          <Q first id="q-prop">What type of property?</Q>
          <div role="radiogroup" aria-labelledby="q-prop" className="grid grid-cols-2 gap-2">
            {HOME.propertyType.map(([v, l]) => <Opt key={v} label={l} on={d.propertyType === v} onClick={() => set("propertyType", v)} />)}
          </div>
          <Q id="q-age">How old is the home?</Q>
          <div role="radiogroup" aria-labelledby="q-age" className="grid grid-cols-2 gap-2">
            {HOME.homeAge.map(([v, l]) => <Opt key={v} label={l} on={d.homeAge === v} onClick={() => set("homeAge", v)} />)}
          </div>
          <Q id="q-listed" hint="This can affect the type of work allowed.">Listed or in a conservation area?</Q>
          <div role="radiogroup" aria-labelledby="q-listed" className="grid grid-cols-3 gap-2">
            {HOME.listed.map(([v, l]) => <Opt key={v} label={l} on={d.listed === v} onClick={() => set("listed", v)} center />)}
          </div>
          <Bar><Back onClick={() => go(2)} /><Next disabled={!d.propertyType || !d.homeAge || !d.listed} onClick={() => go(4)} /></Bar>
        </section>
      )}

      {step === 4 && (
        <section>
          {svc === "roof" && (
            <>
              <Q first id="q-mat" hint="Pick the look you'd like. We'll confirm it at the inspection.">Which material?</Q>
              <div role="radiogroup" aria-labelledby="q-mat" className="space-y-2">
                {cfg.materials.map((m) => <Opt key={m.id} label={m.label} sub={m.blurb} on={d.material === m.id} onClick={() => { set("material", m.id); set("colour", m.colours[0]); }} />)}
              </div>
              {mat && (
                <>
                  <Q id="q-col">Colour</Q>
                  <div role="radiogroup" aria-labelledby="q-col" className="flex flex-wrap gap-2">
                    {mat.colours.map((c) => (
                      <button key={c} type="button" role="radio" aria-checked={d.colour === c} onClick={() => set("colour", c)}
                        className={`min-h-11 rounded-full border-[1.5px] px-4 text-sm font-semibold ${d.colour === c ? "border-brand bg-brand-tint text-brand" : "border-edge"}`}>{c}</button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
          {svc === "repair" && <><Q first id="q-rep" hint="Repairs vary a lot, so you'll get a wide range and we'll confirm after a look.">What&apos;s the problem?</Q>{choices("repairIssue", "q-rep")}</>}
          {svc === "flat" && <><Q first id="q-flat" hint="Roughly is fine.">How big is the flat roof?</Q>{choices("flatSize", "q-flat")}</>}
          {svc === "gutters" && <><Q first id="q-gut">What do you need?</Q>{choices("gutterWork", "q-gut")}</>}
          {svc === "chimney" && (
            <>
              <Q first id="q-chim">How many chimneys?</Q>{choices("chimneys", "q-chim")}
              <Q id="q-scope" hint="Chimneys shared with a neighbour usually need their agreement.">How much should come out?</Q>{choices("chimneyScope", "q-scope")}
            </>
          )}
          {svc === "solar" && <><Q first id="q-sol" hint="We'll confirm the right system after a roof survey.">What size system?</Q>{choices("solarSize", "q-sol")}</>}
          {svc === "other" && (
            <>
              <Q first id="q-notes" hint="A few words is fine. We'll call to talk it through.">Tell us about the job</Q>
              <label htmlFor="f-notes" className="sr-only">Job details</label>
              <textarea id="f-notes" rows={4} maxLength={300} className={`${box} py-2`} value={s("notes")} onChange={(ev) => set("notes", ev.target.value)} />
              <p className="mt-1 text-right text-xs text-mute">{s("notes").length}/300</p>
            </>
          )}
          <Bar><Back onClick={() => go(3)} /><Next disabled={!detailsReady} onClick={() => go(5)} /></Bar>
        </section>
      )}

      {step === 5 && (
        <section>
          <Q first id="q-time">How soon do you need it?</Q>
          <div role="radiogroup" aria-labelledby="q-time" className="space-y-2">
            {HOME.urgency.map(([v, l]) => <Opt key={v} label={l} sub={v === "urgent" ? "We'll flag it so you hear from us quickly" : undefined} on={d.urgency === v} onClick={() => set("urgency", v)} />)}
          </div>
          <Bar><Back onClick={() => go(4)} /><Next disabled={!d.urgency} onClick={() => go(6)} /></Bar>
        </section>
      )}

      {step === 6 && (
        <section>
          <Q first hint="We'll text and email your price as well.">Where should we send your price?</Q>
          <div className="space-y-2.5">
            <Field id="f-name" label="Your name" autoComplete="name" value={s("name")} onChange={(v) => set("name", v)} error={errors.name} />
            <Field id="f-phone" label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" value={s("phone")} onChange={(v) => set("phone", v)} error={errors.phone} />
            <Field id="f-email" label="Email" type="email" inputMode="email" autoComplete="email" value={s("email")} onChange={(v) => set("email", v)} error={errors.email} />
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <input type="text" name="website" tabIndex={-1} autoComplete="off" value={s("website")} onChange={(ev) => set("website", ev.target.value)} />
            </div>
          </div>
          <label className="mt-3 flex gap-2.5 text-[0.8125rem] leading-snug text-mute">
            <input id="f-consent" type="checkbox" className="mt-0.5 size-[18px] flex-none accent-[var(--color-brand)]" checked={d.consent === true} onChange={(ev) => set("consent", ev.target.checked)}
              aria-invalid={!!errors.consent} aria-describedby={errors.consent ? "f-consent-err" : undefined} />
            <span>I agree to {cfg.name} contacting me about this enquiry by text, email or phone, and storing my details for that purpose. <Link href="/legal" target="_blank" className="underline">Privacy notice<span className="sr-only"> (opens in a new tab)</span></Link></span>
          </label>
          {errors.consent && <p id="f-consent-err" className="mt-1 text-[0.8125rem] font-semibold text-bad">{errors.consent}</p>}
          {submitErr && (
            <div role="alert" className="mt-3 rounded-xl border-[1.5px] border-bad bg-bad-tint px-3.5 py-2.5 text-sm text-bad">
              <p>{submitErr.msg}</p>
              {submitErr.field && ["address", "postcode", "town"].includes(submitErr.field) && <button type="button" className="mt-1 min-h-11 font-semibold underline" onClick={() => go(1)}>Change address</button>}
            </div>
          )}
          <Bar><Back onClick={() => go(5)} /><button type="button" disabled={busy} onClick={submit} className="min-h-12 flex-1 rounded-xl bg-brand px-4 text-base font-semibold text-white hover:bg-brand-dark disabled:opacity-50">{busy ? (svc === "roof" ? "Measuring your roof…" : "Working out your price…") : "Show my price"}</button></Bar>
        </section>
      )}

      {step === STEPS + 1 && result && e && (
        <section className="space-y-3">
          {result.outOfArea ? (
            <div className="rounded-2xl border border-edge bg-card p-4">
              <h2 tabIndex={-1} data-step-heading className="text-lg font-semibold outline-none">Sorry, that&apos;s outside the area we cover</h2>
              <p className="mt-1 text-sm text-mute">{cfg.short} works in {cfg.areas.join(", ")} postcodes. Nothing has been saved. Other verified local roofers on the D&amp;G Roof Network may be able to help.</p>
              <Link href="/find" className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white">Find a verified roofer near you</Link>
            </div>
          ) : (
            <>
              <h2 tabIndex={-1} data-step-heading className="text-lg font-semibold outline-none">Your estimate</h2>
              {e.urgency === "urgent" && cfg.phone && (
                <a href={tel(cfg.phone)} className="flex items-center gap-2 rounded-xl border-[1.5px] border-bad bg-bad-tint px-3.5 py-3 text-sm font-semibold text-bad">
                  <Phone size={16} aria-hidden />Active leak? Call us now on {cfg.phone}. We&apos;ve flagged your enquiry as urgent.
                </a>
              )}
              {e.noPrice ? (
                <div className="rounded-2xl border border-edge bg-card px-4 py-3.5">
                  <p className="font-semibold">Thanks, we&apos;ll be in touch</p>
                  <p className="mt-0.5 text-sm text-mute">We&apos;ll look at what you need and come back to you with a price.{e.waitlist ? "" : " You can also book a free inspection below."}</p>
                </div>
              ) : (
                <div className="rounded-2xl bg-brand px-4 py-4 text-white shadow-lg">
                  <p className="text-[0.8125rem] opacity-90">Estimated price · {svc === "roof" && mat ? `${mat.label.toLowerCase()} roof` : SERVICE_INFO[svc ?? "other"].label.toLowerCase()} · {e.basis}</p>
                  <p className="text-[1.875rem] font-bold leading-tight">{gbp(e.low ?? 0)} – {gbp(e.high ?? 0)}</p>
                  <p className="text-[0.8125rem] opacity-90">Final price confirmed at a free {svc === "solar" ? "survey" : "inspection"}.</p>
                </div>
              )}
              {svc === "roof" && mat && (
                <RoofBuilder brand={cfg.short} kind={mat.kind} colour={s("colour") || mat.colours[0]} roofLabel={`${mat.label}${s("colour") ? `, ${s("colour").toLowerCase()}` : ""}`}
                  propertyType={s("propertyType")} token={result.token} roofM2={e.roofM2} measured={e.measured} onPrice={(est) => setResult({ ...result, estimate: est })} />
              )}
              {svc === "solar" && !e.noPrice && (
                <RoofBuilder brand={cfg.short} kind="slate" colour="Blue-grey" roofLabel="" solar={{ kw: SOLAR_KW[s("solarSize") || "unsure"] ?? 4 }} propertyType={s("propertyType")} token={result.token} />
              )}
              {e.waitlist ? (
                <div className="rounded-2xl border border-edge bg-card px-3.5 py-3 text-sm leading-snug"><b className="font-semibold">You&apos;re on our waiting list</b><br /><span className="text-mute">We&apos;re fully booked at the moment and will be in touch as soon as we have space. We&apos;ve sent you a copy of this estimate.</span></div>
              ) : (
                <>
                  <div className="rounded-2xl border border-edge bg-card px-3.5 py-3 text-sm leading-snug"><b className="font-semibold">Earliest start: around {month(e.earliestStart)}</b><br /><span className="text-mute">Estimate only. It depends on our work queue and the weather.</span></div>
                  {booked ? (
                    <div role="status" className="rounded-2xl border-[1.5px] border-good bg-good-tint px-4 py-4 text-center">
                      <h3 className="text-lg font-bold text-good">Inspection booked ✓</h3>
                      <p className="mt-0.5 font-semibold">{slot(booked)}</p>
                      <p className="text-sm text-mute">{s("address")}, {s("postcode").toUpperCase()}</p>
                      <p className="mt-2 text-[0.8125rem] text-mute">We&apos;ve sent you a confirmation. If you can, have your loft hatch clear and any old roof paperwork to hand.</p>
                    </div>
                  ) : result.token ? (
                    <>
                      <Q id="q-book">Book your free inspection</Q>
                      <InspectionPicker token={result.token} days={cfg.days} taken={cfg.taken} onBooked={setBooked} />
                    </>
                  ) : null}
                </>
              )}
              {result.token && (
                <Link href={`/find/r/${result.token}`} className="flex min-h-12 items-center justify-center rounded-xl border border-edge bg-card px-4 text-sm font-semibold">Follow your enquiry, add photos and see your quote →</Link>
              )}
            </>
          )}
          {cfg.phone && <p className="pt-1 text-center text-sm text-mute">Prefer to talk? <a className="inline-block px-1 py-2.5 font-semibold text-brand underline" href={tel(cfg.phone)}>{cfg.phone}</a></p>}
          <p className="text-center"><button type="button" className="min-h-11 px-3 text-[0.8125rem] text-mute underline" onClick={startAgain}>Start a new quote</button></p>
        </section>
      )}
    </div>
  );
}

function Q({ children, id, hint, first }: { children: React.ReactNode; id?: string; hint?: string; first?: boolean }) {
  return (
    <div className={first ? "mb-2.5" : "mb-2.5 mt-5"}>
      <h2 id={id} tabIndex={first ? -1 : undefined} data-step-heading={first ? "" : undefined} className="text-[1.0625rem] font-semibold leading-snug outline-none">{children}</h2>
      {hint && <p className="mt-0.5 text-[0.8125rem] text-mute">{hint}</p>}
    </div>
  );
}
function Opt({ label, sub, on, onClick, center }: { label: string; sub?: string; on: boolean; onClick: () => void; center?: boolean }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick}
      className={`flex min-h-12 w-full items-center gap-3 rounded-xl border-[1.5px] px-3.5 py-2.5 text-left transition ${center ? "justify-center text-center" : ""} ${on ? "border-brand bg-brand-tint" : "border-edge bg-card hover:border-brand/60"}`}>
      {!center && <span aria-hidden className={`grid size-5 flex-none place-items-center rounded-full border-2 ${on ? "border-brand" : "border-edge"}`}>{on && <span className="size-2.5 rounded-full bg-brand" />}</span>}
      <span className="min-w-0"><span className="block text-[0.9375rem] font-semibold leading-snug">{label}</span>{sub && <span className="block text-[0.8125rem] text-mute">{sub}</span>}</span>
    </button>
  );
}
function Field({ id, label, value, onChange, error, upper, ...rest }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; upper?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "id">) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      <input id={id} className={`${box} ${upper ? "uppercase" : ""} ${error ? "border-bad" : ""}`} value={value} onChange={(ev) => onChange(ev.target.value)} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} {...rest} />
      {error && <p id={`${id}-err`} className="mt-1 text-[0.8125rem] font-semibold text-bad">{error}</p>}
    </div>
  );
}
/** Back / Next pinned to the bottom of the phone screen, so the thumb always finds them. */
function Bar({ children }: { children: React.ReactNode }) {
  return <div className="sticky bottom-0 z-10 -mx-4 mt-6 flex gap-2 border-t border-edge/70 bg-[var(--color-page)]/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0">{children}</div>;
}
const Next = ({ disabled, onClick }: { disabled?: boolean; onClick: () => void }) => (
  <button type="button" disabled={disabled} onClick={onClick} className="min-h-12 flex-1 rounded-xl bg-brand px-4 text-base font-semibold text-white hover:bg-brand-dark disabled:opacity-40">Next</button>
);
const Back = ({ onClick }: { onClick: () => void }) => (
  <button type="button" onClick={onClick} className="min-h-12 rounded-xl border border-edge bg-card px-4 text-base font-semibold">Back</button>
);
