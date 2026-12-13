"use client";
// One conversation: messages (newest at the bottom) and a box to reply. Used by company staff, homeowners and applicants.
import { useEffect, useRef, useState } from "react";
import { markSeen, markSeenApplicant, markSeenHome, sendApplicantMessage, sendHomeMessage, sendMessage } from "@/lib/biz/inbox-actions";
import { useRefreshOnChange } from "@/components/useRefreshOnChange";
import { useSave } from "@/components/biz/safety/useSave";

export type ThreadMsg = { id: string; at: string; mine: boolean; name: string; text: string }; // mine: sent from my side; name: "You" or who sent it
type Target = { kind: "staff"; key: string } | { kind: "home"; rooferId: string } | { kind: "applicant"; orgId: string };

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function Thread({ conversationId, title, subtitle, messages, unread, to, draft }: { conversationId?: string; title: string; subtitle?: string; messages: ThreadMsg[]; unread: number; to: Target; draft?: string }) {
  const [text, setText] = useState(draft ?? ""); // draft: a suggested first message, ready to edit
  const { pending, err, run } = useSave();
  const box = useRef<HTMLDivElement>(null);
  useRefreshOnChange(8_000);
  // Newest message in view: scroll the conversation only, never the page
  useEffect(() => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; }, [messages.length]);
  // Opened with unread messages: mark them read (only then, so reading doesn't trigger refreshes for everyone)
  useEffect(() => {
    if (!conversationId || unread === 0) return;
    void (to.kind === "home" ? markSeenHome(conversationId) : to.kind === "applicant" ? markSeenApplicant(conversationId) : markSeen(conversationId));
  }, [conversationId, unread, to.kind]);

  const send = () => {
    const body = text.trim();
    if (!body) return;
    run(() => (to.kind === "home" ? sendHomeMessage(to.rooferId, body) : to.kind === "applicant" ? sendApplicantMessage(to.orgId, body) : sendMessage(to.key, body)), () => setText(""));
  };

  return (
    <section className="surface flex h-[min(70dvh,40rem)] min-h-[24rem] flex-col overflow-hidden" aria-label={`Messages with ${title}`}>
      <header className="border-b border-edge/70 px-4 py-3">
        <b className="block truncate">{title}</b>
        {subtitle && <span className="block truncate text-xs text-mute">{subtitle}</span>}
      </header>
      <div ref={box} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 py-4" aria-live="polite">
        {!messages.length && <p className="m-auto max-w-xs text-center text-sm text-mute">No messages yet. Write the first one below.</p>}
        {messages.map((m) => (
          <div key={m.id} className={`max-w-[85%] ${m.mine ? "self-end text-right" : "self-start"}`}>
            <p className={`whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-left text-[15px] ${m.mine ? "rounded-br-md bg-[color:var(--color-brand)] text-white" : "rounded-bl-md border border-edge bg-card"}`}>{m.text}</p>
            <span className="mt-0.5 block px-1 text-[11px] text-mute">{m.name} · {when(m.at)}</span>
          </div>
        ))}
      </div>
      <form className="border-t border-edge/70 px-4 pb-4 pt-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <div className="flex items-end gap-2">
          <label htmlFor={`reply-${conversationId ?? "new"}`} className="sr-only">Message to {title}</label>
          <textarea id={`reply-${conversationId ?? "new"}`} value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={1000} placeholder={`Write to ${title}…`}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            className="min-h-11 min-w-0 flex-1 resize-none rounded-2xl border border-edge px-4 py-2.5 text-base focus:border-brand focus:outline-none" />
          <button type="submit" disabled={pending || !text.trim()} className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 font-semibold text-white disabled:opacity-60">{pending ? "Sending…" : "Send"}</button>
        </div>
        {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
      </form>
    </section>
  );
}
