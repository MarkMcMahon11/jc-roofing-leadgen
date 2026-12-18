# Roofing careers: how people looking for work meet roofing companies

Updated 13 December 2026.

**In one line:** someone keen to get into roofing applies once on the careers page. Their application goes onto the
**Network feed** that every roofing company on the D&G Roof Network sees. Companies near them get a notice straight
away. Any company can tap **"Message"** on the feed, and the person gets a text with a private link to reply.

## For the person looking for work (no account, no password)

1. Open **/careers** (linked from the main page and the homeowner pages). Three short steps on a phone, about 3 minutes:
   - **About you:** name, mobile, email (optional), town, age group.
   - **What you're after:** apprenticeship, labouring or skilled roofer; experience; skills; cards and tickets
     (CSCS, licence, own transport…); full or part time; when they can start; how far they'll travel.
   - **Your pitch:** a few lines in their own words. They see a live preview of exactly how companies will see them.
2. They must tick **"I'm 16 or over"** and agree to share the application with roofing companies.
3. They land on **My application** (/careers/me) and get a text with their **private link** back to it.
4. On that page they can see how many companies **looked** and how many are **interested**, read and answer messages,
   change the application, **hide it**, say **"I've found work"** (with a company on the network, or elsewhere),
   or **delete everything**.

Their mobile number is **never shown** to companies unless they tick "Let companies phone me". Their email is never
shown. The feed shows "Ryan M."; the full name shows when a company opens the application.

## For roofing companies (owner and office)

- **Network feed** (menu: Messages → Network feed): everyone looking for work, newest first, with distance from
  your yard. Filters: Apprenticeship, Labourer, Skilled roofer, Within reach of us, Our shortlist.
- Each card has **View**, **★ Shortlist** and **Message {name}**.
- Opening someone shows their full application, how many other companies are interested, the phone number (only if
  they allowed it), and a message box with a first message ready to edit.
- **Your stage for them** is private to your company: Shortlisted → Contacted → Interview → Hired, or "Not for us"
  (hides them from your feed only). Add a private note too ("Trial day Monday").
- Sending a message moves them to "Contacted" and texts them. Replies land on the profile and in **Messages**, so
  anyone in the office can pick it up.
- Marking someone **Hired** takes them off the feed, texts them congratulations, and tells the other companies that
  were talking to them. The feed shows it as network news for 30 days ("Kyle J. has started work with Cairn Campbell").

## Rules that keep it clean

| Rule | What happens |
|---|---|
| Age | Applicants confirm they're 16 or over. |
| Spam | A hidden trap box for bots, at most 3 applications a day from one connection, one application per mobile number. |
| Who can message whom | Any roofing company can write first. The applicant can only answer companies that wrote to them. Suppliers can't see the feed. |
| Hidden applications | Companies already talking to the person can carry on. No new companies can start a conversation. |
| 90 days | An application comes off the feed after 90 days. The person gets a text and can put it back up with one tap. |
| Deleting | Hidden or filled applications are **deleted 180 days after the last change**, with their messages. The person can delete everything themselves at any time. |

The daily run (07:00 UTC) does the 90-day and 180-day tidy-up. The privacy notice (Legal & privacy) lists what we
hold about applicants and why.

## Right now nothing actually goes out

The **demo never sends texts or emails.** Messages are only written down (roofing companies can see them in the
outbox). Real texts need the same switches as invoice reminders: Twilio and Resend keys, `DEMO_MODE=off`, and
`PUBLIC_SITE_URL` set so the private link in the text points at the live site. See `docs/reminders.md`.

## Demo data

Both demos have five sample people looking for work (Ryan, Sophie, Callum, Aidan and Darren) and one hire shown as
network news (Kyle). In Demo 1, Cairn Campbell has shortlisted Ryan and is at interview stage with Aidan, with a short
conversation. The phone numbers are from Ofcom's range kept for TV and film (07700 900xxx), so they never reach anyone.

## Ideas for later (not built)

- A careers QR code poster for the Healeys counter and local schools and colleges.
- Companies posting their own vacancies ("Apprentice wanted, Castle Douglas") for people to apply to.
- A platform-admin view to take down an application that breaks the rules.
