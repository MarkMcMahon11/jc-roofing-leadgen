# Roof take-off and CIS

Two tools that save roofing companies time every week.

## Measure the roof: the exact materials, ordered in one tap

On a re-slate, re-tile or insurance job, the owner or office opens the job and fills in **Measure the roof**:

- the covering (slate or tile);
- pointed ends (gables) or sloped ends (hips);
- the outside walls, length and depth;
- the pitch;
- how many ends are open (detached, semi, mid-terrace);
- the chimneys, and the metres of valley and of wall abutment;
- the extra for breakages.

The list updates as they type. It covers slates or tiles, battens, slate or tile nails, batten nails, membrane, ridge and hip tiles, dry ridge and verge (for tiles), mortar (for slates) and lead. Each line says how it was worked out.

- **Save and order what the site needs** saves the list as the job's materials. It sends whatever isn't already delivered or on its way to the best supplier with stock, trusted suppliers first. It uses the same route as "Site running low", so big staff orders still wait for the owner.
- **Just save the list** saves it without ordering.
- If the customer built their house in 3D on the quote page, the form starts from that house's shape and size.

The server works the list out again from the measurements, so the browser's copy can't be tampered with. It uses typical coverage at the usual headlap:

- Spanish or Welsh slate 500×250: 20 a m²
- Marley Modern: 9.7 a m²
- Redland 49: 16.1 a m²

The manufacturer's fixing spec for the pitch and exposure is the final word, and the list can be changed before it's saved. Anything the network doesn't sell is left off. Code: `lib/biz/takeoff.ts` and `components/biz/RoofTakeoff.tsx`. The action is `saveRoofTakeoff` in `lib/biz/sitematerials-actions.ts`.

## CIS: deductions, statements and the monthly return

Money → CIS deductions (owner only) shows each tax month, from the 6th to the 5th:

- **Figures.** Labour is worked out from subcontractors' timesheets (hours ÷ 8 × day rate). The owner types in the materials each subcontractor bought. CIS comes off labour only, never off materials or VAT.
- **Checks.** A missing UTR or HMRC verification number is flagged on the row and on the Money alerts. Record the verification number and date on the Team page.
- **Statements.** There is a printable payment and deduction statement for each subcontractor with the fields HMRC asks for. **Text every subcontractor their statement** sends them by text, and each row shows when it was sent.
- **Checklist.** A step-by-step checklist for the CIS300 return, with "I've filed the return" and "I've paid HMRC" buttons. Once the return is filed and paid, the reminders stop. "Undo filed" unlocks the figures again.
- **Export.** The CSV now has materials, the verification number and the total before CIS.

The app doesn't file to HMRC. The owner files the return on HMRC's CIS online service or in their payroll software. Code: `cisMonth` and `cisChecklist` in `lib/biz/money.ts`, `lib/biz/cis-actions.ts`, and `app/r/money/cis/`.

Who sees pay: the owner sees everyone's hours and pay. Each worker sees only their own on "My hours & pay". The office sees hours but not pay.
