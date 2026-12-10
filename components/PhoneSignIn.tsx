"use client";
// Sign in with your mobile: number → 6-digit code by text → your own side of the app.
import { useEffect, useRef, useState, useTransition } from "react";
import { requestCode, verifyCode } from "@/lib/login-actions";
import { btnGhost, btnPrimary, input, label } from "@/components/ui";

type Person = { name: string; detail: string; phone: string };

export function PhoneSignIn({ people, demo, sms }: { people: Person[]; demo: boolean; sms: boolean }) {
  const [phone, setPhone] = useState("");
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [masked, setMasked] = useState("");
  const [demoCode, setDemoCode] = useState<string | undefined>();
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [wait, setWait] = useState(0); // seconds until "send a new code"
  const [pending, start] = useTransition();
  const codeBox = useRef<HTMLInputElement>(null);

  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(t); }, [wait]);
  useEffect(() => { if (step === "code") codeBox.current?.focus(); }, [step]);

  const send = (num = phone) => start(async () => {
    setErr("");
    const r = await requestCode(num);
    if (!r.ok) { setErr(r.error); return; }
    setMasked(r.masked); setDemoCode(r.demoCode); setCode(""); setStep("code"); setWait(30);
  });
  const check = (c = code) => start(async () => {
    setErr("");
    const r = await verifyCode(phone, c); // on success the server opens your dashboard
    if (r && !r.ok) { setErr(r.error); setCode(""); codeBox.current?.focus(); }
  });

  return (
    <section className="surface p-6" aria-label="Sign in with your phone">
      <div aria-hidden className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand-tint text-2xl">📱</div>
      <h1 className="mt-3 text-center text-2xl font-bold">{step === "phone" ? "Sign in with your phone" : "Enter your code"}</h1>
      {step === "phone" ? (
        <form className="mt-5" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <p className="mb-4 text-center text-sm text-mute">We&apos;ll text a 6-digit code to your mobile. No password to remember.</p>
          <label className={label} htmlFor="signin-phone">Mobile number</label>
          <input id="signin-phone" className={input} type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07700 900101" maxLength={20} required />
          <button type="submit" className={`${btnPrimary} mt-4 min-h-12 w-full`} disabled={pending || !phone.trim()}>{pending ? "Sending…" : "Text me a code"}</button>
        </form>
      ) : (
        <form className="mt-5" onSubmit={(e) => { e.preventDefault(); check(); }}>
          <p className="mb-4 text-center text-sm text-mute">We&apos;ve sent a 6-digit code to <b className="text-ink">{masked}</b>. It works for 10 minutes.</p>
          {demoCode && (
            <p className="mb-4 rounded-xl border border-dashed border-amber-400 bg-amber-50 px-3 py-2 text-center text-sm text-amber-900">
              Demo: your code is <b className="tabular-nums tracking-[0.2em]">{demoCode}</b>{sms ? " (demo numbers are never texted)" : " (in real use it arrives by text)"}
            </p>
          )}
          <label className={label} htmlFor="signin-code">Code</label>
          <input id="signin-code" ref={codeBox} className={`${input} text-center text-2xl font-semibold tabular-nums tracking-[0.5em]`} inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code}
            onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 6); setCode(v); if (v.length === 6) check(v); }} aria-describedby={err ? "signin-err" : undefined} />
          <button type="submit" className={`${btnPrimary} mt-4 min-h-12 w-full`} disabled={pending || code.length !== 6}>{pending ? "Checking…" : "Sign in"}</button>
          <div className="mt-3 flex flex-wrap justify-between gap-2">
            <button type="button" className={btnGhost} onClick={() => { setStep("phone"); setErr(""); }}>Use a different number</button>
            <button type="button" className={btnGhost} disabled={pending || wait > 0} onClick={() => send()}>{wait > 0 ? `New code in ${wait}s` : "Send a new code"}</button>
          </div>
        </form>
      )}
      {err && <p id="signin-err" role="alert" className="mt-3 text-center text-sm text-bad">{err}</p>}
      {demo && people.length > 0 && step === "phone" && (
        <div className="mt-6 border-t border-edge pt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-mute">Demo numbers · tap one</p>
          <ul className="mt-2 space-y-1">
            {people.map((p) => (
              <li key={p.phone}>
                <button type="button" onClick={() => { setPhone(p.phone); send(p.phone); }} disabled={pending} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-2 text-left text-sm hover:bg-brand-tint disabled:opacity-60">
                  <span className="min-w-0"><b className="block truncate">{p.name}</b><span className="block truncate text-xs text-mute">{p.detail}</span></span>
                  <span className="shrink-0 tabular-nums text-mute">{p.phone}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
