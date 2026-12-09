# RoofLink D&G — Supplier OS

Roofing companies in Dumfries & Galloway order materials straight into their supplier's system (pilot: Healeys Roofing Supplies, Dumfries).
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
- **Demo 1** (the default): Healeys, one roofing company (JC Roofing) and one of their customers. Every order is between
  Healeys and JC Roofing; the customer has asked JC Roofing for a quote. "Customer" opens the homeowner side as that customer.
- **Demo 2**: the whole D&G network: 5 suppliers, 20 roofing companies, homeowners and the system owner.

Each demo has its own data (`rooflink-demo1` and `rooflink`: a file in `.data/`, or a row in the Supabase `kv` table),
so changes in one never show in the other. "Start Demo N again" on the main page resets just that demo. With
`DEMO_MODE=off` there is no switch and only the `rooflink` document is used.

## Deploy (one Vercel project + one Supabase project per company)
Env vars: `SESSION_SECRET` (32+ random chars, required), `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SECRET_KEY` (permanent storage — see `supabase.sql`; a Supabase database added from Vercel's Storage tab sets `SUPABASE_URL` and `SUPABASE_SECRET_KEY` for you),
`ANTHROPIC_API_KEY` (optional: photo import, and Ask Foreman's answers to questions it doesn't know), `DEMO_MODE=off` to close the open role picker before real use.
Text messages (sign-in codes): `TWILIO_ACCOUNT_SID` + `TWILIO_AUTH_TOKEN` and either `TWILIO_MESSAGING_SERVICE_SID` (recommended) or `TWILIO_FROM`.
Without them the demo shows sign-in codes on screen, and with `DEMO_MODE=off` sign-in by text stays off.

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
