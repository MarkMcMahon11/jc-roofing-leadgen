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

## Deploy (one Vercel project + one Supabase project per company)
Env vars: `SESSION_SECRET` (32+ random chars, required), `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (permanent storage — see `supabase.sql`),
`ANTHROPIC_API_KEY` (optional: photo import + AI assistant), `DEMO_MODE=off` to close the open role picker before real use.

## Layout
- `lib/engine.ts` — pure rules: stock, reservations, reorder point, auto purchase orders, allocation of incoming stock
- `lib/actions.ts` — every write (server actions), each re-checks role and organisation
- `lib/store.ts` — one JSON document (file locally, Supabase `kv` row with compare-and-swap in production)
- `lib/importer.ts`, `lib/import-sources.ts`, `lib/import-actions.ts` — bring in an existing stock list (link / file / paste / photo)
- `app/s` supplier, `app/r` roofer portal, `app/admin` system owner console
