import "server-only";
// Sends the queued automatic messages for real (brought over from the original roofer app): texts through Twilio, emails
// through Resend. Only for a real company — never in the open demo, where anyone can type any number — and only with
// the provider keys set. Everything else stays "queued" in Sent automatically, exactly as before.
import { after } from "next/server";
import { demoMode } from "./session";
import { getDbFor, mutateDbFor } from "./store";
import { sendSms, smsEnabled } from "./sms";
import type { Db, Message } from "./types";

const RESEND_KEY = () => process.env.RESEND_API_KEY?.trim();
const RESEND_FROM = () => process.env.RESEND_FROM?.trim();
export const emailEnabled = () => !!(RESEND_KEY() && RESEND_FROM());
/** Is anything actually sent? (texts, emails, and why not) */
export function sendingState() {
  const sms = smsEnabled(), email = emailEnabled(), demo = demoMode();
  return { sms: sms && !demo, email: email && !demo, why: demo ? "this is the demo" : !sms && !email ? "no text or email provider is connected yet" : "" };
}

const STALE = 10 * 60_000; // a send that never reported back
const FRESH = 24 * 3_600_000; // only messages written in the last day go out (no backlog blast when sending is switched on)

/** UK numbers in the +44 form Twilio wants, or null. */
export function toE164(p: string): string | null {
  let n = p.replace(/[\s\-().]/g, "");
  if (n.startsWith("0044")) n = `+44${n.slice(4)}`;
  else if (n.startsWith("0")) n = `+44${n.slice(1)}`;
  return /^\+447\d{9}$/.test(n) ? n : null; // mobiles only: landlines can't take texts
}

/** "Cairn Campbell via D&G Roof Network <hello@…>" from RESEND_FROM ("Name <address>" or a bare address). */
export function fromHeader(orgName: string, from: string) {
  const addr = from.match(/<([^>]+)>/)?.[1] ?? from;
  const name = orgName.replace(/ \(demo\)$/, "").replace(/["<>\r\n]/g, "").trim();
  return name ? `${name} via D&G Roof Network <${addr}>` : from;
}

export type Job = { id: string; orgId: string; channel: Message["channel"]; to: string; subject?: string; body: string; orgName: string };

/** Claim up to `max` queued messages (oldest first) and mark them "sending", so two senders never send the same one. Mutates db. */
export function claimBatch(db: Db, now: number, can: { sms: boolean; email: boolean }, max = 25): Job[] {
  for (const m of db.messages) {
    if (m.status === "sending" && now - Date.parse(m.claimedAt ?? m.at) > STALE) Object.assign(m, { status: "failed", error: "Sending didn't finish. Check with the customer before sending again." });
  }
  const out: Job[] = [];
  for (let i = db.messages.length - 1; i >= 0 && out.length < max; i--) { // newest are at the front
    const m = db.messages[i];
    if (m.status !== "queued" || now - Date.parse(m.at) > FRESH) continue;
    const text = m.channel === "sms" || m.channel === "whatsapp"; // WhatsApp isn't connected yet: those go as texts
    if ((text && !can.sms) || (m.channel === "email" && !can.email)) continue;
    const org = db.orgs.find((o) => o.id === m.orgId);
    // "owner" means the company's owner (or manager): their own mobile from their sign-in
    const to = m.to === "owner" ? db.users.find((u) => u.orgId === m.orgId && (u.role === "owner" || u.role === "manager") && u.phone)?.phone ?? "" : m.to;
    Object.assign(m, { status: "sending", claimedAt: new Date(now).toISOString(), ...(m.channel === "whatsapp" ? { via: "sms" } : {}) });
    out.push({ id: m.id, orgId: m.orgId, channel: m.channel, to, subject: m.subject, body: m.body, orgName: org?.name ?? "" });
  }
  return out;
}

async function sendEmail(to: string, subject: string, text: string, orgName: string) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_KEY()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: fromHeader(orgName, RESEND_FROM()!), to, subject, text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) { console.error("[email]", r.status, (await r.text().catch(() => "")).slice(0, 200)); throw new Error(`The email service refused it (${r.status}).`); }
}

/** Send what's queued (real companies with keys only). Records exactly what happened: a failed send is never shown as sent. */
export async function deliverQueued(max = 25): Promise<{ sent: number; failed: number }> {
  const st = sendingState();
  if (!st.sms && !st.email) return { sent: 0, failed: 0 };
  const now = Date.now();
  if (!(await getDbFor("2")).messages.some((m) => (m.status === "queued" && now - Date.parse(m.at) < FRESH) || m.status === "sending")) return { sent: 0, failed: 0 }; // nothing to do: no write
  const jobs = await mutateDbFor("2", (db) => claimBatch(db, Date.now(), st, max));
  if (!jobs.length) return { sent: 0, failed: 0 };
  const results = await Promise.all(jobs.map(async (j): Promise<[string, string | null]> => {
    try {
      if (j.channel === "email") {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(j.to)) throw new Error("No valid email address.");
        await sendEmail(j.to, j.subject || `A message from ${j.orgName.replace(/ \(demo\)$/, "")}`, j.body, j.orgName);
      } else {
        const to = toE164(j.to);
        if (!to) throw new Error("No mobile number to text.");
        await sendSms(to, j.body);
      }
      return [j.id, null];
    } catch (e) {
      return [j.id, (e as Error).message || "Couldn't send."];
    }
  }));
  const at = new Date().toISOString();
  await mutateDbFor("2", (db) => {
    for (const [id, err] of results) {
      const m = db.messages.find((x) => x.id === id);
      if (m) Object.assign(m, err ? { status: "failed", error: err } : { status: "sent", sentAt: at, error: undefined });
    }
  });
  const failed = results.filter(([, e]) => e).length;
  return { sent: results.length - failed, failed };
}

/** After this request has answered, send anything just queued (no waiting for the customer). Safe to call anywhere. */
export function deliverSoon() {
  const st = sendingState();
  if (!st.sms && !st.email) return;
  try {
    after(() => deliverQueued().catch((e) => console.error("[deliver]", e)));
  } catch { /* outside a request (tests, scripts): the daily run picks it up */ }
}
