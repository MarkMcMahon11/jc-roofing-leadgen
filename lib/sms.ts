import "server-only";
// Text messages through Twilio (REST, no SDK). Off unless TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN and either
// TWILIO_MESSAGING_SERVICE_SID (recommended: sender pool and SMS-pumping protection) or TWILIO_FROM are set.
const sid = () => process.env.TWILIO_ACCOUNT_SID?.trim();
const token = () => process.env.TWILIO_AUTH_TOKEN?.trim();
const service = () => process.env.TWILIO_MESSAGING_SERVICE_SID?.trim();
const from = () => process.env.TWILIO_FROM?.trim();
export const smsEnabled = () => !!(sid() && token() && (service() || from()));

/** Send one text to an E.164 number (+44…). Throws a readable error if Twilio refuses it. */
export async function sendSms(to: string, body: string) {
  const form = new URLSearchParams({ To: to, Body: body });
  if (service()) form.set("MessagingServiceSid", service()!); else form.set("From", from()!);
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid()!)}/Messages.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${sid()}:${token()}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
    signal: AbortSignal.timeout(10_000),
  });
  if (r.ok) return;
  const e = (await r.json().catch(() => ({}))) as { code?: number; message?: string };
  console.error("[sms]", r.status, e.code, e.message);
  if (e.code === 21211 || e.code === 21614) throw new Error("That number can't receive texts. Check it and try again.");
  if (e.code === 21610) throw new Error("That number has opted out of texts from us.");
  throw new Error("We couldn't send the text just now. Please try again in a minute.");
}
