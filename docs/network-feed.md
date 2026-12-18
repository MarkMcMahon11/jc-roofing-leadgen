# The Network feed: deals, news and people looking for work

Updated 13 December 2026.

**In one line:** the Network feed is the trade's own feed. Suppliers post **deals** for the roofing companies that
buy from them, anyone on the network can post **news**, and people looking for roofing work show up there too
(see `docs/recruitment.md`). Roofing companies order a deal with one tap, and the saving comes off their
**monthly statement** on its own line.

## Where it is

| Who | Where | What they see |
|---|---|---|
| Roofing company (owner, office) | Messages → **Network feed** (`/r/feed`) | Every supplier's deals, all news, people looking for work |
| Supplier (manager, counter) | Messages → **Network feed** (`/s/feed`) | **Only their own deals**, all news, results for each deal |
| The network (system owner) | Network → **Network feed** (`/admin/feed`) | Everything, plus what's been reported and taken down |

Tabs along the top: **Everything**, **Deals**, **News**, and for roofers **Looking for work**. On a phone the
longer tab names are shortened ("All", "People") so they fit.

## Deals (suppliers)

Only the supplier's **manager** can post a deal (the counter staff can post news). Tap **Post a deal**, then:

1. **Headline** and a line of detail.
2. **Which products:** search their own catalogue, or add a whole range (e.g. "Leadwork") in one tap. Up to 12.
3. **The deal**, one of:
   - **% off** (1% to 75%) on everything picked;
   - **Deal price** on one product (must be below the usual price);
   - **No price cut**, for things like free delivery (it shows on the feed but nothing is credited).
4. **Last day.** Up to 90 days ahead. The deal runs to the end of that day, UK time.

When it goes live, every roofing company that has ordered from that supplier in the last six months gets a notice.
The supplier sees, under each deal: **orders placed under it**, **£ to credit on statements**, and how many
companies tapped **Useful**. The manager can **End deal now** or **Take down** at any time.

**Rival suppliers never see each other's deals.** A supplier's feed shows only their own.

## How the saving reaches the roofer

- Roofers tap **Order this** on a deal. The order page opens with that supplier and product already in the basket.
- Orders are placed at the normal trade price. Nothing about picking, delivery or stock changes.
- The order page shows a green tag: "🏷️ *deal name*: £X off, credited on the monthly statement".
- When the supplier makes the monthly statement, each deal saving is its own line, for example
  `Deal: 15% off code 4 lead · 4 × Lead code 4, 150 mm (order HR-1063)   −£22.80`.
- What counts: what was actually sent (the picked quantity, plus any approved substitute if that product is on a deal too),
  ordered between the deal starting and its last day. Cancelled orders don't count. If two deals cover the same
  product, the roofer gets the better one, never both.
- Ending or taking down a deal early doesn't take the saving away from orders already placed before that.

Note: the supplier's **Sales** figures still show full trade price. The deal savings show on statements as credits.

## News (everyone)

Supplier managers and counter staff, roofing company owners and office staff, and the network can post news:
a headline, a few lines, and an optional link (it must start with `https://`). News stays on the feed for four
months. News from the network itself goes to **every company** as a notice; news from a company doesn't send notices.

Each company can post up to 10 things a day.

## Keeping it clean

- **Useful:** one tap per company. The poster sees how many companies found it useful.
- **Report:** anyone can report someone else's post with a short reason. The network gets a notice straight away and
  sees it under **Reported**. The company that posted it is not told who reported it.
- **Take down:** the poster can take down their own post. The network can take down anything. When it takes down
  another company's post it must give a reason, which is sent to that company. Taken-down posts disappear from everyone's feed and are listed
  under **Taken down** for the network.

## Demo data

In the demos, the feed starts with a few posts so it isn't empty: two from the network (welcome, and frosty mornings),
sample deals from the first suppliers (10% off ridge and verge, 8% off membranes and felt, free timber delivery),
and a "Job done" post from Cairn Campbell. Company posts carry a **Sample** badge. The deal prices come from the demo
catalogue, not real Healeys prices.

## Ideas for later

- Photos on posts (needs photo storage set up).
- Deal tags inside the order builder itself, so a roofer sees "on deal" while building any order.
- Let a supplier target a deal at chosen roofing companies only.
- A weekly round-up text of new deals for roofers who want one.
