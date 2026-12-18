// Ordering from a merchant who isn't on the network yet: the order goes to them as a private link (text and/or email),
// they open it on their phone and tap "We'll deliver on…" or "Can't do it". No login, no app. The page also invites
// them onto the network, so every outside order is a chance to grow it. Pure helpers, easy to test.
import type { Db, Org, OutsideOrder, OutsideSupplier } from "../types";
import { ymd } from "../format";

export const OUTSIDE_STATUS: Record<OutsideOrder["status"], { label: string; tone: "blue" | "green" | "red" | "teal" | "gray" }> = {
  sent: { label: "Waiting for the supplier", tone: "blue" },
  confirmed: { label: "Delivery confirmed", tone: "green" },
  declined: { label: "Supplier can't do it", tone: "red" },
  delivered: { label: "Delivered", tone: "teal" },
  cancelled: { label: "Cancelled", tone: "gray" },
};
export const WINDOW_TEXT: Record<OutsideOrder["window"], string> = { am: "morning", pm: "afternoon", any: "any time" };
export const MAX_RESENDS = 3;

const dayText = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** The roofer's next order reference, e.g. "CC-0007": the company's initials and a running number. */
export function nextOutsideRef(db: Db, org: Org) {
  const first = org.short.split(/\s+/)[0].replace(/[^A-Za-z]/g, "");
  // "AB Roofing" → AB, "D&G Roofing" → DG; otherwise the words' initials ("Cairn Campbell" → CC)
  const initials = (/^[A-Z]{2,4}$/.test(first) ? first : (org.short.match(/\b[A-Za-z]/g) ?? ["R"]).join("").toUpperCase().slice(0, 3)) || "R";
  const n = db.outsideOrders.filter((o) => o.rooferId === org.id).length + 1;
  return `${initials}-${String(n).padStart(4, "0")}`;
}

/** UK mobile? Texts can only go to mobiles; landlines get the email. */
export const isMobile = (phone?: string) => !!phone && /^(?:\+44|0044|0)7\d{9}$/.test(phone.replace(/[\s()-]/g, ""));

/** Who the supplier will hear from, and how: a text to a mobile, an email if there's an address. */
export function channelsFor(s: Pick<OutsideSupplier, "phone" | "email">) {
  return { sms: isMobile(s.phone), email: !!s.email };
}

export function orderMessages(o: OutsideOrder, s: OutsideSupplier, org: Org, link: string, again = false) {
  const items = o.items.map((i) => `• ${i.qty} ${i.unit} ${i.description}`).join("\n");
  const hello = s.contact ? `Hi ${s.contact.split(" ")[0]}` : "Hello";
  const acct = s.account ? ` (account ${s.account})` : "";
  const sms = `${again ? "Reminder: " : ""}${org.short} would like materials delivered to ${o.siteName} by ${dayText(o.deliverBy)}${acct}. Order ${o.ref}: ${link} — tap to confirm the delivery date.`;
  const emailBody = `${hello},\n\n${again ? "Just a reminder — we haven't heard back about this order yet.\n\n" : ""}${org.name} would like these materials delivered${acct}:\n\n${items}\n\nDeliver to: ${o.siteName}, ${o.address}\nBy: ${dayText(o.deliverBy)} (${WINDOW_TEXT[o.window]})${o.contactName || o.contactPhone ? `\nOn site: ${[o.contactName, o.contactPhone].filter(Boolean).join(", ")}` : ""}${o.notes ? `\n\nNotes: ${o.notes}` : ""}\n\nPlease confirm the delivery date (or let us know you can't) here — one tap, no login:\n${link}\n\nThank you,\n${org.name}${org.phone ? `\n${org.phone}` : ""}`;
  return { sms, emailSubject: `${again ? "Reminder: " : ""}Delivery request ${o.ref} from ${org.short}`, emailBody };
}

/** Outside orders needing the roofer's attention (for "Waiting on you"): declined, or no answer for 2 days, or due today and not confirmed. */
export function outsideAlerts(db: Db, rooferId: string, now: number) {
  const today = ymd(now);
  const out: { text: string; href: string; level: "action" | "warning" }[] = [];
  for (const o of db.outsideOrders.filter((x) => x.rooferId === rooferId)) {
    const sup = db.outsideSuppliers.find((s) => s.id === o.supplierId)?.name ?? "the supplier";
    if (o.status === "declined") out.push({ text: `${o.ref}: ${sup} can't supply it${o.reply?.note ? ` (“${o.reply.note}”)` : ""} — order elsewhere`, href: "/r/orders#outside", level: "warning" });
    else if (o.status === "sent" && o.deliverBy <= today) out.push({ text: `${o.ref} is due ${o.deliverBy < today ? "already" : "today"} and ${sup} hasn't confirmed — give them a call`, href: "/r/orders#outside", level: "warning" });
    else if (o.status === "sent" && now - Date.parse(o.sends[o.sends.length - 1] ?? o.createdAt) > 2 * 86_400_000) out.push({ text: `${o.ref}: no answer from ${sup} for 2 days — send a reminder or call`, href: "/r/orders#outside", level: "action" });
    else if (o.status === "confirmed" && o.reply?.date && o.reply.date < today) out.push({ text: `${o.ref} from ${sup} was due ${dayText(o.reply.date)} — mark it delivered when it's in`, href: "/r/orders#outside", level: "action" });
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === "warning" ? -1 : 1));
}

// ---- Demo only: Cairn Campbell orders from a local merchant that isn't on the network (made-up name and numbers) ----
export function seedOutside(db: Db, rooferId: string, now: number) {
  const org = db.orgs.find((o) => o.id === rooferId);
  if (!org) return;
  const d = (n: number) => ymd(now + n * 86_400_000);
  const at = (n: number) => new Date(now + n * 86_400_000).toISOString();
  db.outsideSuppliers.push({ id: "os_cc1", rooferId, name: "Nithsdale Timber & Slate (sample)", contact: "Gary", phone: "07700 900612", email: "orders@example.com", account: "CAM-118", active: true, createdAt: at(-40) });
  const job = db.jobs.find((j) => j.rooferId === rooferId && (j.status === "booked" || j.status === "in_progress"));
  const base = { rooferId, supplierId: "os_cc1", window: "am" as const, by: "Cairn Campbell" };
  db.outsideOrders.push(
    { ...base, id: "oo_cc1", ref: "CC-0001", token: "demoCcOutsideOrder0001xx", jobId: job?.id, siteName: job ? `${job.title}` : "Yard", address: job ? `${job.address}, ${job.town}` : "Yard",
      items: [{ description: "Treated roofing batten 25×50, 4.8 m", qty: 60, unit: "lengths" }, { description: "Breathable membrane 1 m × 50 m", qty: 3, unit: "rolls" }],
      deliverBy: d(3), status: "confirmed", reply: { at: at(-1), action: "confirm", date: d(3) }, sends: [at(-2)], createdAt: at(-2),
      log: [{ at: at(-2), text: "Sent to Nithsdale Timber & Slate (sample) by Cairn Campbell" }, { at: at(-1), text: `Supplier: delivery confirmed by Nithsdale Timber & Slate (sample) for ${d(3)}` }] },
    { ...base, id: "oo_cc2", ref: "CC-0002", token: "demoCcOutsideOrder0002xx", siteName: "Cairn Campbell yard", address: "Yard, Dumfries", window: "any",
      items: [{ description: "Lead flashing code 4, 300 mm × 6 m", qty: 2, unit: "rolls" }],
      deliverBy: d(6), status: "sent", sends: [at(-0.2)], createdAt: at(-0.2), log: [{ at: at(-0.2), text: "Sent to Nithsdale Timber & Slate (sample) by Cairn Campbell" }] },
  );
}
