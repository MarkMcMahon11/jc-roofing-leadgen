// Business facts used in more than one place. Change here, not in components or messages.
// Empty means "not confirmed yet": the pages then leave that detail out rather than show a wrong one.
// TO CONFIRM WITH CAIRN: phone, email, address, legal name, ICO number. (The phone and address carried over from the JC Roofing build were removed on 2026-12-19.)
export const BUSINESS = {
  name: "Cairn Campbell Roofing",
  /** Who the business legally is, for the privacy notice and terms: e.g. "Cairn Campbell, trading as Cairn Campbell Roofing", or "Cairn Campbell Roofing Ltd (SC123456)". */
  legalName: "",
  phone: "",
  email: "",
  address: "",
  /** ICO data protection fee registration number, once paid (ico.org.uk/fee). */
  icoNumber: "",
};
export const telHref = BUSINESS.phone ? `tel:${BUSINESS.phone.replace(/\s/g, "")}` : "";
/** "or call 07…" when a phone number is set, otherwise nothing. */
export const orCall = (lead = " or call us on ") => (BUSINESS.phone ? `${lead}${BUSINESS.phone}` : "");
/** The public website, used in links sent by WhatsApp, text and email. */
export const SITE_URL = (process.env.SITE_URL?.trim() || "https://cairn-campbell-roofing.vercel.app").replace(/\/+$/, "");

// Recorded with every lead so we can show exactly what the customer agreed to.
export const CONSENT_VERSION = "2026-12-19-v2"; // v2 adds "18 or over and own the property or have the owner's permission"

// Data retention (matches /legal): unbooked enquiries 6 months, inspected but no job 24 months.
// Customers whose job went ahead are NOT deleted automatically: they're kept 6 years (or the guarantee, if longer) and listed for the owner to review.
export const RETAIN_UNBOOKED_DAYS = 183;
export const RETAIN_ALL_DAYS = 730;
export const RETAIN_WON_DAYS = 2192;
