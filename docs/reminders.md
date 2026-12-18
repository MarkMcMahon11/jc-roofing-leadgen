# Who chases unpaid bills, by text and email

Updated 13 December 2026.

**The app chases, not a person.** Every morning the daily run (07:00 UTC, which is 7am in the UK in winter and 8am in
summer) looks for bills that are **7, 14 and 30 days late** and sends a reminder for each. Each step is sent once.
If a bill has skipped a step, only the latest one goes, never three at once. Anyone who handles the money can also
press **"Chase now"** at any time.

## Who gets chased, and how

| Bill | Sent by | Sent to | How |
|---|---|---|---|
| Monthly trade statement | The supplier (e.g. Healeys) | The roofing company's owner | A notice in the app and a **text** to the owner's mobile (or the company phone if the owner has no mobile on file). **No email yet**: the app doesn't store an email address for roofing companies. |
| Invoice | The roofing company | The homeowner | A **text** and an **email**, to the phone and email on the customer's record. Emails show as from "Cairn Campbell via D&G Roof Network". |

- **Statements:** Healeys' manager gets a note in the app each time a reminder goes out. Reminders stop as soon as the roofer taps **"We've paid"**. If the money isn't there, the manager presses "Not in the bank" and reminders start again.
- **Invoices:** reminders stop when the roofing company marks the invoice paid.

## What each reminder says

| Days late | Invoices (to homeowners) | Statements (to roofing companies) |
|---|---|---|
| 7 | Friendly reminder, with a link to view the invoice | Reminder, and "if you've paid, tap We've paid" |
| 14 | Overdue: please pay this week, or call if there's a problem | Overdue: please pay this week, or call if there's a problem |
| 30 | Final reminder: pay within 7 days or agree a plan, or further steps will be taken to recover the debt | Final reminder: pay within 7 days or call, or the account may be put on hold |

## Right now nothing actually goes out

- **The demo never sends.** Anyone can type any number into the open demo, so messages are only written down. Roofing companies see them under Customers → **"Sent automatically"**. Healeys sees them on each statement under **"Reminders and messages"**.
- **To send for real** (one Vercel project per company, with the demo switched off), add these in Vercel:
  - **Texts: Twilio.** `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and either `TWILIO_MESSAGING_SERVICE_SID` or `TWILIO_FROM`.
  - **Emails: Resend.** `RESEND_API_KEY` and `RESEND_FROM` (a sender on a domain you've verified in Resend).
  - **The daily run:** `CRON_SECRET`.
  - **Links in texts and emails:** `PUBLIC_SITE_URL`, the web address of the app.
  - **Switch off the demo:** `DEMO_MODE=off`.

## Ideas, not built yet
- An email address for each roofing company, so statement reminders go by email as well as text.
- Hide the greyed-out "Pay by card" button until card payments are switched on (see `docs/payments.md`).
