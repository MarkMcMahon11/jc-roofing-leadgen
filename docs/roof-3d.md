# See your new roof go on

After a customer gets a **new roof** price on a roofing company's quote page (`/quote/<company>`), they can build a 3D
model of a home like theirs and watch the whole job done in about 10 seconds. It is also on their enquiry page
(`/find/r/<link>`), in the "Your instant price" box.

It's there to help the customer picture the job and understand what they're paying for, and to make the roofing
company look the part. It isn't a survey: the page says so, and the roofer checks the real roof at the free inspection.

## What the customer does

1. Taps **See your new roof go on** under their price.
2. Answers a few taps, already filled in from the quote where possible:
   - house type (detached, semi, terraced, bungalow) and floors;
   - roof shape: pointed ends (gable) or sloped all round (hip);
   - chimney, yes or no;
   - walls: white or cream render, roughcast, red or blond sandstone, red or buff brick, grey stone.
3. Optionally adds a photo of the front of the house. The app reads the colour of the walls from the middle of the
   picture (ignoring windows, sky and glare) and picks the nearest finish. **The photo is not uploaded**: it stays on
   their phone. On the enquiry page they can use the first photo they already sent instead.
4. Says how steep the roof is (shallow about 25°, medium about 35°, steep about 45°; slate starts as steep, tile as
   medium) and, for a closer price, **measures their house** (below).
5. Taps **Build my home in 3D**. The new roof is the material and colour from their quote (e.g. natural slate,
   charcoal).

## Measuring the roof (a closer price)

The instant price needs the roof's size. In order of accuracy:

1. **Measured from the air.** If `GOOGLE_MAPS_API_KEY` is set, the quote page asks Google's Solar API for the roof's
   area at their address. The 3D builder then just shows "about 92 m², measured from the air" and draws the model to
   that size. (Google charges for these lookups beyond its free monthly allowance; the key is the owner's to set up.)
2. **Measured by the customer.** Otherwise the builder asks for the outside walls of their house: the front wall
   (along the street) and the side wall (front to back), in metres or paced out in ordinary steps (a step counts as
   0.75 m). On a semi or terrace, only their own house. The app works out the roof:
   *roof area = (front wall + overhangs at the free ends) × (side wall + 0.3 m eaves each side) ÷ cos(pitch)*.
   The same sum holds for pointed-end and sloped-all-round roofs. Walls must be 3–40 m by 3–20 m, and a roof outside
   20–600 m² isn't priced.
3. **A typical size** for the house type (`ROOF_M2` in `lib/quotepage.ts`), as before.

When the customer builds their home with measurements, the server works the price out again from the roofer's own
rates (`lib/biz/roof3d-price.ts`; never from the browser) and the price on their screen updates, with the basis
"about 98 m² (from your measurements)". The roofer gets one notification ("Fiona measured their house… roof about 98 m²
(was about 85 m²). Their instant price is now …"), Enquiries says "roof measured by the customer", and the 3D line shows
the walls they gave. A roof measured from the air isn't changed, and once the roofer has sent a proper quote, that's the
price. It is still an estimate: the roofer measures properly at the free inspection.

## The timelapse

About 9–10 seconds, with a caption for each step and a progress bar:

| Step | What happens |
|------|--------------|
| Your home today | The old roof, worn, with moss and a few slipped slates |
| Scaffold goes up | Built the way it is on site: sole boards and base plates, then uprights with ledgers and transoms lift by lift, boards at the gutter, then guard rails, toe boards and a ladder |
| Old roof stripped | Old slates or tiles come off, top courses first |
| Timbers checked | Rafters and (for slate) sarking boards; a few renewed |
| Breathable membrane | Rolled on from the gutter up |
| New battens | Tiles only: slates in Scotland usually go on sarking |
| New slates / tiles | Laid course by course, from the gutter to the top |
| Ridge and lead | Ridge tiles, and lead flashing round the chimney |
| Scaffold down | Taken down top first; the new roof is done |

On a semi or terrace only their part of the roof is redone; next door's stays as it is, and the scaffold stops at the
shared wall. The camera turns slowly round the house; the customer can drag to turn it themselves, pause, and watch again.
**Make a video** records the timelapse with the roofer's name and the captions on it, to save or send to family
(where the phone supports it). With "reduce motion" switched on, the finished roof is shown straight away.

## Solar panels

On a **solar panels** price the same builder shows **See your solar panels go on** instead (quote page and enquiry
page). Their roof stays as it is; the timelapse (about 10 seconds) is:

1. Your home today, 2. Scaffold goes up, 3. Roof brackets fitted (a slate or tile lifts while each bracket goes onto a
rafter underneath), 4. Rails fixed on, 5. Panels clamped on, row by row from the bottom, 6. Wired up and tested,
7. Scaffold down, all tidied.

Extra taps for solar: what the roof is covered in (slate, grey tiles, red tiles: the quote doesn't ask) and **which side
of the roof gets the most sun** (front, back, or not sure: then the front is shown and the roofer checks at the survey).
The camera and the model's sun go round to the side with the panels.

How many panels: from the system size on the quote, about 2.5 per kW (3 kW about 8, 4 kW about 10, 6 kW about 15),
the same rule as the price. They're laid out on the sunny side in `panelLayout` (`lib/roof3d.ts`): upright panels of
about 1.13 × 1.72 m, kept 0.5 m up from the gutter edge, 0.4 m down from the ridge and in from the ends (and from the
shared wall of a semi or terrace), and 0.3 m round a chimney; on a roof sloped all round the rows get shorter towards the
top. Rows are kept even. If they don't all fit, the model shows the ones that do and says so: "About 8 of them fit on the
back of a roof this size … the roofer will work out the best layout at the free survey". Measuring the walls is optional
for solar, and only changes how many fit: the solar price doesn't change.

The roofer sees the sunny side with the home on the enquiry: "… · most sun on the back of the roof".

## What the roofer sees

The home the customer built is kept with their enquiry (only its answers, never the photo), so the owner and office see
it in **Enquiries** under the price shown, e.g.:

> Their home, as they built it in 3D: Semi-detached · 2 floors · roof sloped all round · chimney · walls: red brick (from their photo) · measured 7.5 × 8.3 m, steep roof: about 98 m²

Only the customer who sent the enquiry (the same browser) can see or change their 3D home.

## How it's built

- `lib/roof3d.ts`: the house answers (checked with zod), guesses from the quote, colours, the wall-colour match, the
  steps and their timings, and the one-line summary for the roofer. Tested in `lib/roof3d.test.ts`.
- `components/roof3d/scene.ts`: the 3D model and animation, drawn with three.js. Slates and tiles are drawn as one
  instanced mesh, so a few thousand of them run smoothly on a phone. three.js only downloads when someone opens the 3D
  view.
- `components/roof3d/RoofBuilder.tsx`: the taps, the viewer and the video button.
- `lib/biz/roof3d-actions.ts`: `saveHouse` keeps the answers with the enquiry, checking the customer's browser key,
  and re-prices from their measurements (`lib/biz/roof3d-price.ts`, tested in `roof3d-price.test.ts`).

## Later: their actual house from a photo

This version builds a model of a home *like* theirs from a few taps. Turning the customer's own photo into a 3D model,
or a photo-real AI video of their actual house being re-roofed, needs a paid AI image/video service (an account and an
API key, and a small cost per video). That would be a separate step, and only with the owner's go-ahead.
