"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { downloadMyData, requestDeletion } from "@/lib/biz/legal-actions";
import { CONSENTS, consentLabel, LEGAL_EVENT, LEGAL_VERSION, readSaved, type Saved } from "@/lib/legal";
import { saveAcceptance, type LegalWho } from "./LegalGate";
import { btnDanger, btnGhost, btnPrimary } from "./ui";

/** Remembered choices on this device (re-read when the pop-up saves). */
function useSaved() {
  const [saved, setSaved] = useState<Saved | null>(null);
  useEffect(() => {
    const read = () => setSaved(readSaved());
    read();
    window.addEventListener(LEGAL_EVENT, read);
    return () => window.removeEventListener(LEGAL_EVENT, read);
  }, []);
  return saved;
}

/** "Accept now" for an owner / office / manager whose company hasn't accepted the current SA + DPA. */
export function AcceptAgreement({ who }: { who: LegalWho }) {
  const saved = useSaved();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  if (!who) return null;
  return (
    <div className="mt-3">
      <p className="text-sm">By pressing the button, <b>{who.name}</b> ({who.roleLabel}) accepts the Service Agreement and Data Processing Agreement (version {LEGAL_VERSION}) on behalf of <b>{who.company}</b>, and confirms they have read the privacy notice.</p>
      <button type="button" className={`${btnPrimary} mt-2`} disabled={pending} onClick={() => start(async () => {
        const cur = saved?.version === LEGAL_VERSION ? saved.consents : {};
        const r = await saveAcceptance(who, { ...cur, privacy: true, sa_dpa: true });
        setMsg(r.ok ? "" : r.error);
        router.refresh();
      })}>{pending ? "Saving…" : "Accept now"}</button>
      {msg && <p role="alert" className="mt-1 text-sm text-bad">{msg}</p>}
    </div>
  );
}

/** Section 5: switch the optional consents on or off. */
export function ConsentChoices({ who }: { who: LegalWho }) {
  const saved = useSaved();
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const optional = CONSENTS.filter((c) => !c.required);
  const current = saved?.version === LEGAL_VERSION ? saved.consents : {};
  const set = async (id: string, on: boolean) => {
    const r = await saveAcceptance(who, { ...current, [id]: on });
    setMsg(r.ok ? "Saved." : who && saved?.version !== LEGAL_VERSION ? "Saved on this device. Agree to the current version to save it to your account." : r.error);
    if (who) router.refresh();
  };
  return (
    <div className="space-y-2">
      {optional.map((c) => (
        <label key={c.id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-edge p-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--color-brand)]" checked={current[c.id] === true} onChange={(e) => set(c.id, e.target.checked)} />
          <span>{consentLabel(c, who?.company)}</span>
        </label>
      ))}
      <p className="text-xs text-mute" aria-live="polite">{msg || (saved ? `You agreed to version ${saved.version} on this device on ${new Date(saved.at).toLocaleDateString("en-GB")}.` : "You haven't agreed on this device yet.")}</p>
    </div>
  );
}

/** Section 6: download my data / ask to delete it. */
export function YourData({ who, email }: { who: LegalWho; email: string }) {
  const saved = useSaved();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [note, setNote] = useState("");
  const download = () => start(async () => {
    setMsg("");
    let server: unknown = null;
    if (who) {
      const r = await downloadMyData();
      if (!r.ok) { setMsg(r.error); return; }
      server = r.data;
    }
    const blob = new Blob([JSON.stringify({ app: "D&G Roof Network OS", onThisDevice: { legalAcceptance: saved }, ...(server ? { heldOnServer: server } : {}) }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "dg-roof-network-my-data.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  const del = () => start(async () => {
    if (!window.confirm("Send a request to delete your personal data? Your company's owner and D&G Roof Network will be told.")) return;
    const r = await requestDeletion(note);
    setMsg(r.ok ? "Request recorded. Your company's owner and D&G Roof Network have been told; we'll confirm by email or phone." : r.error);
  });
  return (
    <div className="space-y-3">
      <div>
        <button type="button" className={btnGhost} disabled={pending} onClick={download}>Download my data</button>
        <p className="mt-1 text-xs text-mute">A JSON file of what D&amp;G Roof Network holds about you{who ? "" : " on this device (sign in to include your account)"}.</p>
      </div>
      {who ? (
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="del-note">Ask to delete my data (optional note)</label>
          <textarea id="del-note" maxLength={500} rows={2} value={note} onChange={(e) => setNote(e.target.value)} className="w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-base" />
          <button type="button" className={`${btnDanger} mt-2`} disabled={pending} onClick={del}>Ask to delete my data</button>
        </div>
      ) : (
        <p className="text-sm">To ask us to delete your data, email <b>{email}</b> with your name and the company you work for or bought from.</p>
      )}
      {msg && <p role="status" className="text-sm">{msg}</p>}
    </div>
  );
}
