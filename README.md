# RoofBridge

RoofBridge is a nationwide network that bridges roofing companies, their merchants and homeowners, launching region by region; Dumfries & Galloway is the first.
It is a trading name of Maximus Studios (company registration in progress; the company number, ICO number and registered office go in **Network → Protections** once they exist).

Roofing companies order materials straight into their supplier's system (pilot: Healeys Roofing Supplies, Dumfries).
The yard picks against a checklist, roofers approve any substitute, the driver records proof of delivery, and the roofer checks it in on site.
Stock is an append-only ledger; low stock auto-drafts purchase orders to each item's manufacturer for one-click "Approve & order";
incoming deliveries are reserved for waiting roofer orders first come, first served.

## Run
```
npm install
npm run dev        # http://localhost:3000 — demo role picker, sample data in .data/
npm test           # engine + importer tests
```

## Two demos (switch at the top of the main page, or in the yellow demo bar)
- **Demo 1** (the default): Healeys, one roofing company (Cairn Campbell) and one of their customers. Every order is between
  Healeys and Cairn Campbell; the customer has asked Cairn Campbell for a quote. "Customer" opens the homeowner side as that customer.
- **Demo 2**: the whole network in Dumfries & Galloway: 5 suppliers, 20 roofing companies, homeowners and the system owner.

Each demo has its own data (`rooflink-demo1` and `rooflink`: a file in `.data/`, or a row in the Supabase `kv` table),
so changes in one never show in the other. "Start Demo N again" on the main page resets just that demo. With
`DEMO_MODE=off` there is no switch and only the `rooflink` document is used.

## Deploy (one Vercel project + one Supabase project per company)
Env vars: `SESSION_SECRET` (32+ random chars, required), `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SECRET_KEY` (permanent storage — see `supabase.sql`; a Supabase database added from Vercel's Storage tab sets `SUPABASE_URL` and `SUPABASE_SECRET_KEY` for you),
`ANTHROPIC_API_KEY` (optional: photo import, and Ask Foreman's answers to questions it doesn't know), `DEMO_MODE=off` to close the open role picker before real use.
Text messages (sign-in codes, and every text the app sends): `TWILIO_ACCOUNT_SID` + `TWILIO_AUTH_TOKEN` and either `TWILIO_MESSAGING_SERVICE_SID` (recommended) or `TWILIO_FROM`.
Without them the demo shows sign-in codes on screen, and with `DEMO_MODE=off` sign-in by text stays off.
Emails: `RESEND_API_KEY` + `RESEND_FROM` (a sender on a domain verified in Resend). Scheduled runs: `CRON_SECRET` (Vercel sends it).
Links in texts and emails: `PUBLIC_SITE_URL` (e.g. `https://app.example.co.uk`). Roof measuring from the air on the quote page: `GOOGLE_MAPS_API_KEY` (Geocoding + Solar API).

**Nothing is ever really sent in the demo.** Texts and emails are queued and shown under "Sent automatically"; they only go
out with `DEMO_MODE=off` and the keys above (`lib/deliver.ts`). WhatsApp messages go as ordinary texts until WhatsApp is connected.

## Scheduled runs (`vercel.json`)
- `/api/cron/morning` 06:00 UTC — crew get their job for today and tomorrow, the owner a short briefing (companies that switched "Morning texts" on).
- `/api/cron/daily` 07:00 UTC — payment chases (invoices and suppliers' monthly statements, which are also drafted here on the 1st), review requests, yearly reminders, safety and van reminders, weather warnings, notifications, and job applications past 90 days (hidden) or 180 days (deleted).

## Brought over from the original roofer app
This repository used to hold one roofing company's own website and back office (its history is still in git). Those parts now live
inside the OS, for every roofing company, without doubling up on what the network already did:
- **Instant-quote page** (`/quote/<company>`, settings at `/r/quote-page`): a customer gets a price range and books a free
  inspection; the lead lands in Enquiries with the price shown (`lib/quotepage.ts`, `lib/biz/quotepage-actions.ts`).
  For a new roof the customer can then **see their new roof go on**: a 3D model of a home like theirs and a 10-second
  timelapse of the whole job, and measure their house (metres or paced steps) for a closer price (`docs/roof-3d.md`).
- **Vans** (`/r/vans`): MOT, tax, insurance, servicing by date and miles, garage visits, usual driver; **drivers' licences**
  (expiry, points, the 6-monthly DVLA check); **fines** (`/r/fines`): name the driver in time, points onto their licence
  (`lib/biz/fleet.ts`).
- **Running costs** (`/r/costs`, owner only): fuel, insurance, repairs, fines… Finished garage visits and paid fines add
  themselves; Profit shows what's left after running costs.
- **Other suppliers** (`/r/orders/outside`): order from a merchant who isn't on the network; they get a private link
  (`/supply/<token>`) by text / email and confirm the date with one tap. The page invites them to join (`lib/biz/outside.ts`).
- **Activity** (`/r/activity`), **lead pins** on the Jobs map, and **morning texts** to the crew (`lib/biz/crewday.ts`).
- Not brought over: the two-way WhatsApp chatbot. It needs a verified WhatsApp Business number (Meta); Ask Foreman covers
  questions in the app meanwhile.

## Ask Foreman, Messages and sign-in by text
- **Ask Foreman** (`/s/foreman`, `/r/foreman`): plain-English questions answered from the company's own live figures
  (`lib/biz/foreman.ts`); money only for the supplier manager and roofer owner. A question it doesn't know goes to Claude
  when `ANTHROPIC_API_KEY` is set, with only that person's facts (`foremanFacts`), a few times an hour per person.
- **Messages** (`/s/inbox`, `/r/inbox`, homeowner `/me/messages`): two-way conversations between companies that deal with
  each other and between a roofer and the homeowners who asked it for work (`lib/biz/inbox.ts`); the office roles share
  one inbox per company.
- **Sign in by text** (`/login`): a 6-digit code to the person's mobile (`lib/phone-login.ts`, `lib/login-actions.ts`):
  hashed, 10 minutes, 5 tries, limited per number and per connection. Demo staff use Ofcom's drama numbers
  (07700 900xxx), which are never texted. A mobile can be added with "+ Add staff".

## Layout
- `lib/engine.ts` — pure rules: stock, reservations, reorder point, auto purchase orders, allocation of incoming stock
- `lib/actions.ts` — every write (server actions), each re-checks role and organisation
- `lib/store.ts` — one JSON document per demo (file locally, Supabase `kv` row with compare-and-swap in production); `lib/demo.ts` picks which
- `lib/importer.ts`, `lib/import-sources.ts`, `lib/import-actions.ts` — bring in an existing stock list (link / file / paste / photo)
- `app/s` supplier, `app/r` roofer portal, `app/admin` system owner console

## Plain-English notes
- `docs/payments.md`: how money moves on the platform, and the Stripe steps (on hold for now).
- `docs/reminders.md`: who chases unpaid bills, by text and email, and what is needed to send them for real.
- `docs/trade-statements.md`: suppliers' monthly statements to roofing companies, and the monthly Sage export.
- `docs/joining.md`: how a new roofing company joins. It asks at /start, the system owner approves it at /admin/join, and the owner follows a "Getting started" list.
- `docs/materials-and-cis.md`: measuring a roof gives the exact materials list and orders it in one tap; CIS covers deductions, subcontractor statements and the monthly return checklist.
- [Protections before real firms join](docs/protections.md): terms, roofer insurance checks, sign-ins, company details, own insurance.
- [Scaffold and action plan](docs/action-plan.md): scaffold parts by name, the plan in 3D, owner approval sends it to the crew and the customer.
- [RoofBridge](docs/roofbridge.md): the new name, what changed and the checks before registering it.
- `docs/recruitment.md`: roofing careers. People apply once at /careers with their CV, and roofing companies reach them from the Network feed.
- `docs/roof-3d.md`: "See your new roof go on": the customer's 3D home and the 10-second re-roof timelapse (and, on a solar
  price, their solar panels going on, with how many fit on the sunny side).
- `docs/network-feed.md`: the Network feed. Supplier deals (saving credited on the monthly statement), trade news, Useful, Report and take-downs.
