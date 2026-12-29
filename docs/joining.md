# Joining the network: how a new roofing company gets on D&G Roof Network

Updated 30 December 2026.

**In one line:** a roofing company fills in a short form at **/start**. The system owner checks it's a real roofing
company and taps **Approve**. The company is then set up, its owner signs in with their mobile, and a
**"Getting started"** list on their home screen walks them through the first steps.

Nobody pays anything here. The page shows no prices. Platform subscriptions are on hold until there are clients on the
platform (see `docs/payments.md`).

## For the roofing company (no password)

1. Open **/start**. It's linked from the main page ("Put your roofing company on the network") and from the sign-in
   page ("Roofing company not on the network yet? Ask to join").
2. The page says what they get: their own instant-quote page, ordering straight from their supplier, jobs and crew, and
   finding people through the careers feed. It also says how joining works: tell us, we check, sign in with your mobile.
3. The form, about 2 minutes on a phone:
   - **Your company:** name, town, the postcode areas they cover (the letters at the start of a postcode, like
     `DG, CA`), and a colour for the top of their screens (8 choices, all readable with white writing on them). A live
     preview shows their header.
   - **Suppliers on the network they have an account with** (optional): they can order from them straight away.
   - **You:** name, mobile (they sign in with a code texted to it), email, and anything else we should know.
   - A tick to say they run the company (or have the owner's permission) and agree to us keeping the details.
4. They see **"Thanks, we've got your request"** and get a text and email saying the same.

The form stops a request when:
- the mobile already signs in to the network,
- there's already a waiting request with that mobile,
- or a company with the same name is already on the network. "Ltd", "Roofing" and the like don't count, so
  "Cairn Campbell Roofing Ltd" is the same as "Cairn Campbell".

## For the system owner

- A notification (**"… is asking to join the network"**) and a banner on the **Network** page lead to
  **Network → Asking to join** (/admin/join).
- Each request shows the company, town, areas, owner, mobile (tap to call), email, colour, the suppliers they named and
  what they wrote. **Check it's a real roofing company before approving:** once approved it can sign in, order from
  suppliers and, once it switches its quote page on, take customers' enquiries. It shows in homeowners'
  **"Find a verified roofer"** only after it has finished 3 jobs on the app and has a crew of at least two.
- **Approve: put them on the network** sets up:
  - the company, with its own short job-reference letters (e.g. "SS" for Solway Slaters), its colour and its town;
  - its owner, who signs in with the mobile from the form;
  - its suppliers: the ones they named become trusted, the first is the default, and each one gets a notice that the
    company has joined;
  - its quote page, **switched off**, with typical prices and the areas they cover, so they check their prices first.

  The owner gets a text and email: "welcome … sign in with this mobile".
- **Decline…** asks for an optional reason (e.g. "We only cover Dumfries & Galloway for now"). The reason goes in the
  text and email to them.
- Decided requests stay on the page for 90 days, then are deleted by the daily run. An approved company stays on the
  network: its details carry on as its company record.

## For the new company's owner: "Getting started"

The first time they sign in, their home screen shows **"Welcome to the network: get … set up"**, a list of five steps
that tick themselves off as they're done:

1. **Add your logo** (/r/brand)
2. **Check your prices and switch on your quote page** (/r/quote-page)
3. **Add your team** (/r/team)
4. **Add your bank details** (/r/money), which go on invoices
5. **Order materials from your supplier** (/r/find)

The list goes when everything is done, or when the owner taps **Hide this list**. Only the owner sees it. Companies that
were set up before this feature (like Cairn Campbell) never see it.

## Texts and emails

Texts and emails are written but only **sent** once sending is switched on (see `docs/reminders.md`). In the demo nothing
is sent. Instead, the thank-you screen has a button to open the system owner and approve the request yourself.

## Privacy

The privacy notice (/legal) lists what a request holds and why: to check the company before it goes on the network and
to tell its owner the decision. Only the system owner sees a request. It is deleted 90 days after it is decided.

## Spam

Like the careers form, the form has a hidden box that only bots fill in, and limits: 3 requests a day from one
connection and 30 an hour in total.

## In the code

- `lib/biz/join.ts`: the rules (the form check, asking, approving, declining, the daily tidy-up, the setup steps),
  with tests in `lib/biz/join.test.ts`.
- `lib/biz/join-actions.ts`: what the screens call (the public form; approve and decline for the system owner only).
- `app/start/page.tsx` and `components/join/JoinForm.tsx`: the public page.
- `app/admin/join/page.tsx` and `components/join/JoinDecision.tsx`: the system owner's list.
- `components/join/GettingStarted.tsx`: the new owner's list on /r.
