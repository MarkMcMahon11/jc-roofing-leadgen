# Scaffold and action plan

On every job (**Jobs → the job → 📋 Action plan**):

1. **Work out the scaffold.** Enter the house (filled in from the roof measurements or the customer's 3D home) and the height to the gutter. You get every part by name as you type: tubes by length (21 ft, 16 ft, 13 ft and so on), double, putlog, swivel and sleeve couplers, boards, toe boards and clips, base plates, sole boards, ladders, gates, ties, brick guards, tags and signs, and barriers, lights and a permit if it's on the pavement. It also gives the build steps and the safety rules. Rules: `lib/biz/scaffold.ts`. This is an estimate to prepare and check the scaffolder's quote with; their design (TG20 compliance sheet or their own design) is the final word.
2. **Measure the roof** (already there): slates or tiles, battens, membrane rolls, nails, ridge, lead.
3. **The owner approves the plan.** One tap, and it goes straight to:
   - every crew member on the job, by WhatsApp and in their own account ("📋 Action plan for …"); anyone put on the job later gets it at once.
   - the customer, by text (or email), with a link to their own page `/p/<key>`: the plan for their home, with no prices and no parts list.
   If the measurements change after approval, the plan shows "Changed since it was sent" and the owner approves the update, which goes out again.
4. **In 3D.** The crew's plan (`/r/jobs/<id>/plan`) and the customer's page play the job on the 3D house, stage by stage: scaffold up, old roof off, timbers, membrane, battens, slates or tiles, ridge and lead, scaffold down. Solar jobs show brackets, rails, panels and wiring. Under the model is what each stage needs; tap a stage to jump to it. The full lists are below, ready to print and tick off.
5. **Crew confirm** with "I've read the action plan"; the owner sees who has.
6. **Scaffold up.** When the scaffold is recorded as up (Safety on the job), the crew are told it's ready to start and to look for the green tag.

Rules and messages: `lib/biz/actionplan.ts` (tests: `actionplan.test.ts`, `scaffold.test.ts`).
