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
4. Taps **Build my home in 3D**. The new roof is the material and colour from their quote (e.g. natural slate,
   charcoal).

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

## What the roofer sees

The home the customer built is kept with their enquiry (only its answers, never the photo), so the owner and office see
it in **Enquiries** under the price shown, e.g.:

> Their home, as they built it in 3D: Semi-detached · 2 floors · roof sloped all round · chimney · walls: red brick (from their photo)

Only the customer who sent the enquiry (the same browser) can see or change their 3D home.

## How it's built

- `lib/roof3d.ts`: the house answers (checked with zod), guesses from the quote, colours, the wall-colour match, the
  steps and their timings, and the one-line summary for the roofer. Tested in `lib/roof3d.test.ts`.
- `components/roof3d/scene.ts`: the 3D model and animation, drawn with three.js. Slates and tiles are drawn as one
  instanced mesh, so a few thousand of them run smoothly on a phone. three.js only downloads when someone opens the 3D
  view.
- `components/roof3d/RoofBuilder.tsx`: the taps, the viewer and the video button.
- `lib/biz/roof3d-actions.ts`: `saveHouse` keeps the answers with the enquiry, checking the customer's browser key.

## Later: their actual house from a photo

This version builds a model of a home *like* theirs from a few taps. Turning the customer's own photo into a 3D model,
or a photo-real AI video of their actual house being re-roofed, needs a paid AI image/video service (an account and an
API key, and a small cost per video). That would be a separate step, and only with the owner's go-ahead.
