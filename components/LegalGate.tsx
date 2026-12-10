"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { acceptLegal } from "@/lib/biz/legal-actions";
import { APP_NAME, consentLabel, consentsFor, initialConsents, isAccepted, LEGAL_EVENT, LEGAL_VERSION, NEVER_SOLD, readSaved, requiredDone, writeSaved } from "@/lib/legal";
import type { Role } from "@/lib/types";
import { btnPrimary } from "./ui";

export type LegalWho = { role: Role; name: string; roleLabel: string; company: string; serverAccepted: boolean } | null;

/** Save on this device straight away, then on the server; a failed server write is retried on the next page load. */
export async function saveAcceptance(who: LegalWho, consents: Record<string, boolean>) {
  writeSaved({ version: LEGAL_VERSION, at: new Date().toISOString(), consents });
  if (!who) return { ok: true as const };
  try {
    return await acceptLegal({ version: LEGAL_VERSION, consents, userAgent: navigator.userAgent.slice(0, 120) });
  } catch {
    return { ok: false as const, error: "Saved on this device; we'll save it to your account next time." };
  }
}

/**
 * "Your privacy & our agreement" — full-screen, shown before anything else on the first visit, whenever LEGAL_VERSION
 * changes, and again after sign-in if this role has extra required ticks (owners: SA + DPA; crew/drivers: location).
 * Esc does not close it; focus stays inside. Not shown on /legal itself so the full text can be read first, nor to visitors
 * on a roofer's quote page (its own form asks for consent).
 */
export function LegalGate({ who }: { who: LegalWho }) {
  const role = who?.role ?? null;
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const synced = useRef(false);
  // Server refreshes hand over a new `who` object each time; only re-check when something in it actually changed.
  const whoRef = useRef(who);
  const whoKey = who ? `${who.role}|${who.name}|${who.company}|${who.serverAccepted}` : "";
  useEffect(() => { whoRef.current = who; });

  useEffect(() => {
    const check = () => {
      const saved = readSaved();
      const who = whoRef.current;
      if (isAccepted(saved, role)) {
        setOpen(false);
        // Accepted on this device but not yet on the server (signed in later, or the last write failed): copy it up quietly.
        if (who && !who.serverAccepted && !synced.current && saved) { synced.current = true; void saveAcceptance(who, saved.consents).catch(() => {}); }
        return;
      }
      setTicks(initialConsents(role, saved));
      // A roofer's public quote page asks the customer for consent in its own form, so a visitor isn't stopped there first
      setOpen(!path.startsWith("/legal") && !((path.startsWith("/quote/") || path.startsWith("/supply/")) && !role));
    };
    check();
    window.addEventListener(LEGAL_EVENT, check); // e.g. "Accept now" on the Legal page
    return () => window.removeEventListener(LEGAL_EVENT, check);
  }, [role, path, whoKey]);

  useEffect(() => {
    if (!open) return;
    const el = box.current;
    el?.querySelector<HTMLElement>("input,button,a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); return; }
      if (e.key !== "Tab" || !el) return;
      const f = [...el.querySelectorAll<HTMLElement>("a[href],input,button:not([disabled])")];
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (!el.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey, true); document.body.style.overflow = prev; };
  }, [open]);

  if (!open) return null;
  const list = consentsFor(role);
  const ready = requiredDone(ticks, role);
  const agree = async () => {
    if (!ready) return;
    setBusy(true);
    await saveAcceptance(who, ticks); // never blocks: already saved on this device
    setBusy(false);
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 p-2 sm:items-center sm:p-4 print:hidden" role="dialog" aria-modal="true" aria-labelledby="legal-title" aria-describedby="legal-intro">
      <div ref={box} className="flex max-h-[calc(100dvh-1rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-card shadow-2xl ring-1 ring-edge">
        <div className="overflow-y-auto p-4 sm:p-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-brand"><ShieldCheck size={20} aria-hidden /> Privacy and security are built into {APP_NAME}</p>
          <h2 id="legal-title" className="mt-2 text-xl font-bold">Your privacy &amp; our agreement</h2>
          <ul id="legal-intro" className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-mute">
            <li>We hold work data: names, roles and phone numbers of staff, orders, deliveries, jobs, and homeowners&apos; contact details entered by their roofer.</li>
            <li>We use it only to run the service for your company, keep sites safe and meet legal duties.</li>
            <li>It is stored in the UK (London). Crew and driver locations are shared only when they clock in or share a delivery.</li>
            <li>{NEVER_SOLD}</li>
            <li>You can see, download, correct or ask us to delete your data at any time, and complain to the ICO.</li>
          </ul>
          <p className="mt-3 text-sm"><Link href="/legal" className="font-semibold text-brand underline">Read the full Legal &amp; privacy page</Link></p>
          {who && (
            <p className="mt-3 rounded-lg bg-brand-tint px-3 py-2 text-sm">Signed in as <b>{who.name}</b> ({who.roleLabel}), {who.company}</p>
          )}
          <fieldset className="mt-3 space-y-2">
            <legend className="sr-only">Your agreement</legend>
            {list.map((c) => (
              <label key={c.id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-edge p-3 text-sm has-[:checked]:border-brand">
                <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--color-brand)]" checked={ticks[c.id] === true} onChange={(e) => setTicks((t) => ({ ...t, [c.id]: e.target.checked }))} />
                <span>{consentLabel(c, who?.company)}{c.required && <span className="ml-1 text-xs font-semibold text-bad">Required</span>}</span>
              </label>
            ))}
          </fieldset>
        </div>
        <div className="border-t border-edge p-4 sm:px-5">
          <button type="button" className={`${btnPrimary} w-full min-h-12`} disabled={!ready || busy} onClick={agree}>{busy ? "Saving…" : "I agree and continue"}</button>
          {!ready && <p className="mt-2 text-center text-xs text-mute">Tick the required boxes to continue.</p>}
          <p className="mt-2 text-center text-xs text-mute">Version {LEGAL_VERSION}</p>
        </div>
      </div>
    </div>
  );
}
