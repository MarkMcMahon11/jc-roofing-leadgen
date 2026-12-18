# Monthly trade statements: how they work

Updated 14 December 2026. For suppliers (e.g. Healeys) and the roofing companies they supply.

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

## Into Sage (supplier manager): Statements → Sage export

For a supplier that keeps its books in **Sage 50 Accounts** (the version installed on the office computer).

- **Once a month**, pick the month and press **"Download … for Sage"**. You get one file to import into Sage.
- **What's in it:**
  - every statement **sent** that month, as an invoice on that company's account (or a credit note, if its credits came to more than its goods);
  - every payment **marked as paid** that month, as a payment on account into the bank, to allocate in Sage.
- **One line per statement, for the whole statement.** VAT is 20% (tax code T1), so the balance in Sage matches the app to the penny. Payments use tax code T9. The statement number (like ST-1004) is the reference on both, so allocating is easy.
- **Codes:**
  - Sales goes to nominal 4000 and the bank to 1200 (Sage's own defaults) unless you set your own.
  - Each roofing company gets an **account reference** of up to 8 letters or numbers. The app suggests one from the name (Cairn Campbell → CAIRNCAM).
  - If a company already has an account in your Sage, type its reference in, then **Save codes**. Two companies can't share one.
- **Customer list:** a second download with every roofing company that trades with you (reference, name, town, contact, phone), for Sage's *Customer records* import. Use it for companies not yet in Sage.
- **Importing:**
  1. Back up Sage first.
  2. File, Import, *Audit trail transactions*.
  3. Pick the file. The first row is the column headings.
  4. Allocate the payments.
- **Import each month once**, after it ends. The page warns you if the month isn't over yet.

**It's a file, not a live link.** Sage 50 runs on the office computer and has no web connection for the app to post into.

**Check before the first import:**
- **If you already raise an invoice in Sage for each delivery**, importing the statements as well would count the sales twice. Agree it with your accountant first.
- **Sage Accounting (the online version)** takes a different import file. It isn't built yet. Its CSV import of invoices needs the Standard plan or above.
- The column layout follows Sage 50's audit-trail import: Type, Account Reference, Nominal A/C Ref, Department Code, Date, Reference, Details, Net Amount, Tax Code, Tax Amount. Do a test import into a backed-up company the first time.

Only the manager can see the page or download the files. Others get "Forbidden".

## For the roofing company (owner only): Money → Supplier statements

- Every statement from every supplier, with what's owed, what's overdue, and what's been paid.
- Each line shows the order, the job and the site, and links to the order, so it can be checked before paying.
- **"We've paid"** tells the supplier, and the reminders stop. The supplier confirms once the money is in the bank.
- The materials already count towards each job's costs on Profit.

## In the code
`lib/biz/statements.ts` (the rules and the daily run), `lib/biz/statement-actions.ts` (the buttons),
`app/s/statements`, `app/r/statements`, `components/biz/statements`. Tests: `lib/biz/statements.test.ts`.
Sage: `lib/biz/sage.ts` (the file layouts), `app/s/statements/sage`, `app/api/export/sage`. Tests: `lib/biz/sage.test.ts`.
