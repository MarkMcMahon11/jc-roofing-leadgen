# How money moves on D&G Roof Network OS

Updated 13 December 2026.

The app keeps track of what is owed and what has been paid. It does not move money itself: payments go from one
bank account to another, and someone marks them paid in the app.

## The three money flows

| Who pays | Who gets paid | What the app does | Status |
|---|---|---|---|
| Roofing companies | Their supplier (e.g. Healeys) | **Monthly trade statement** for everything that left the yard. Paid by bank transfer. See `docs/trade-statements.md`. | Built |
| Homeowners | Their roofing company | **Invoices**: deposit, stage and final. VAT at 20%, reverse charge or none. Paid by bank transfer, cash or cheque. Export for Xero or QuickBooks, plus the CIS return. | Built |
| Suppliers and roofing companies | D&G Roof Network (you) | **Memberships**: a monthly fee for using the platform. | On hold |

Both statements and invoices are chased automatically when they're late. See `docs/reminders.md`.

## Bank details

Each company types its own bank details once, and they print on everything it sends:
- **Healeys (and every supplier):** Sales → Statements → "Bank details and terms". This is also where the number of days roofers get to pay is set (30 to start).
- **Roofing companies:** Money → "Your bank details", printed on their invoices.

Until a company adds them, the statement or invoice asks the customer to call for the bank details.

## Card payments and memberships: ON HOLD

**Decision, 13 December 2026:** hold Stripe until there are clients on the platform.

Until then, the "Pay by card" button on statements and invoices is greyed out, with the words "Card payments switch on when Stripe is connected".

### When you're ready, the steps only you can do
1. In the **Vercel dashboard**, open the project, go to **Integrations**, add **Stripe** and connect it to the project. That adds the payment keys to the project for you.
2. In Stripe, turn on **Connect**. Each supplier and roofing company then links its own Stripe account, and card payments go **straight into their bank**. The platform never holds anyone else's money. Holding it would need authorisation from the FCA.
3. Decide the **monthly membership prices** for suppliers and for roofing companies.

### Then the build (about one session's work)
- A working "Pay by card" button on statements and on homeowner invoices, which marks them paid when the money clears.
- Memberships: sign-up, monthly billing, and what happens when a payment fails.
