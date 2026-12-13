# Monthly trade statements: how they work

Updated 13 December 2026. For suppliers (e.g. Healeys) and the roofing companies they supply.

## For the supplier (manager only): Sales → Statements

1. **On the 1st of each month** the app makes a **draft** statement for every roofing company that took goods last month. The manager gets a notice saying how many are ready.
2. **What goes on:** every order that left the yard (delivered, collected or on the van) up to the end of the month, and not already billed. Only what actually went out is billed: if an order went out short, only the picked amount is charged.
3. **Prices are fixed when the statement is made.** A price change afterwards doesn't alter it.
4. **Orders with an open problem** (short, damaged, wrong item) are held back and go on the next statement once sorted. Nothing is missed and nothing is billed twice.
5. **Check each draft.** Add a **credit** (e.g. slates returned) or a **charge** (e.g. a pallet charge), or delete the draft. Deleted drafts put their orders back for the next statement.
6. **Send** one at a time, or **"Send all drafts"**. The roofer is told in the app and by text. The due date comes from your terms: 30 days unless you change it.
7. **Get paid.** When the money arrives, press **"Mark paid"**. If the roofer has said they've paid, the statement shows "Says paid: check the bank": press "It's in: mark paid" or "Not in the bank".
8. **Late payers** are reminded automatically at 7, 14 and 30 days (see `docs/reminders.md`), or press "Chase now".

You can also make statements for any month that has ended with **"Make statements"**, for example to catch up.

**The four totals at the top:** owed to you, overdue, paid this month, and goods out so far this month (next month's statements).

**Print / PDF** gives a clean copy to post or attach. VAT is 20% on the whole statement (building materials).

## For the roofing company (owner only): Money → Supplier statements

- Every statement from every supplier, with what's owed, what's overdue, and what's been paid.
- Each line shows the order, the job and the site, and links to the order, so it can be checked before paying.
- **"We've paid"** tells the supplier, and the reminders stop. The supplier confirms once the money is in the bank.
- The materials already count towards each job's costs on Profit.

## In the code
`lib/biz/statements.ts` (the rules and the daily run), `lib/biz/statement-actions.ts` (the buttons),
`app/s/statements`, `app/r/statements`, `components/biz/statements`. Tests: `lib/biz/statements.test.ts`.
