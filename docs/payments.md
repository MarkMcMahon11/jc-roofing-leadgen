# How money moves on D&G Roof Network OS

Updated 2 January 2027.

The app keeps track of what is owed and what has been paid. It does not move money itself: payments go from one
bank account to another, and someone marks them paid in the app.

## The three money flows

| Who pays | Who gets paid | What the app does | Status |
|---|---|---|---|
| Roofing companies | Their supplier (e.g. Healeys) | **Monthly trade statement** for everything that left the yard. Paid by bank transfer. See `docs/trade-statements.md`. | Built |
| Homeowners | Their roofing company | **Invoices**: deposit, stage and final. VAT at 20%, reverse charge or none. Paid by bank transfer, cash or cheque. Export for Xero or QuickBooks, plus the CIS return. | Built |
| Suppliers and roofing companies | D&G Roof Network (you) | **Memberships**: free to join, then a monthly fee for using the platform. | On hold: prices to decide |

Both statements and invoices are chased automatically when they're late. See `docs/reminders.md`.

## Bank details

Each company types its own bank details once, and they print on everything it sends:
- **Healeys (and every supplier):** Sales → Statements → "Bank details and terms". This is also where the number of days roofers get to pay is set (30 to start).
- **Roofing companies:** Money → "Your bank details", printed on their invoices.

Until a company adds them, the statement or invoice asks the customer to call for the bank details.

## Card payments: NOT PLANNED. Memberships: ON HOLD

**Decision, 2 January 2027:** customers don't pay through the network. Invoices and trade statements are made on the network and sent to the customer, who pays the roofer or supplier directly by bank transfer. The "Pay by card" buttons have been removed. The network's income is the monthly membership (joining is free). Prices are still to be decided.

If card payments are ever wanted later, the safe route is Stripe Connect: card payments go straight into each company's own bank, so the platform never holds anyone else's money. Holding it would need authorisation from the FCA.
