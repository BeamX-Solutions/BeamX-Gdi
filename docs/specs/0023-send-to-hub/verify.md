# Verify: Send a won lead to Hub · spec 0023 · updated 2026-12-19

_Steps derived from spec 0023 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones. Run them against a Hub you can write to (a local Hub with `npm run db:local`, or Hub production once its schema is applied), with `HUB_URL` and `HUB_LENS_SECRET` set in Lens and the same secret as `LENS_SHARED_SECRET` in Hub. Use test accounts only._

## UI / manual

- [ ] As staff, open `/staff/leads`. A lead with status Contacted shows no Send to Hub button. Set it to Won: the button appears → AC-1
- [ ] Unset `HUB_URL` in Lens and reload: the Won lead shows a disabled Send to Hub with "Hub is not connected" → AC-1
- [ ] A Won client who turned contact off: their client page shows "This client turned contact off, so Lens won't send them to Hub" and no button; they are not on the leads list → AC-2
- [ ] Open the dialog: it shows the client name, contact, email and the note. Send stays off until the box "The client agreed to become a BeamX client" is ticked → AC-3
- [ ] Client with a business name in their profile → the preview's Client is the business name. Clear the business name → it is the account name. No name either → it is the email → AC-4 (value source: name fallback)
- [ ] The note's first line ends with today's Lagos date (try just after midnight UTC, when Lagos is already on the next day) → AC-5 (value source: `lagosDate(now)`)
- [ ] A client with Stellar run twice and Beacon once: the note has one Stellar line (the newer run) and one Beacon line, each with its Lagos date; the last line is the Lens client page link with no double slash → AC-5 (value source: `latestReportsByTool`, `NEXT_PUBLIC_APP_URL`)
- [ ] A client with no completed report: the note says "No report yet" → AC-5
- [ ] Tick and Send: the dialog closes, the row shows **In Hub**, and the pill opens `<HUB_URL>/team/clients/<id>` in a new tab. In Hub, the client has the name, contact, email, the note in internal notes, and one team only activity entry "Added from Lens by <staff email>"; no invite email is sent → AC-7, AC-9
- [ ] Change the lead's status to Not interested: the In Hub pill stays → AC-9
- [ ] A Won client whose email already belongs to a Hub client (as contact email, or as a portal user): Send shows **Linked in Hub**, pointing at that existing client, and Hub shows nothing new → AC-8
- [ ] Set a wrong `HUB_LENS_SECRET` in Lens: Send shows "Lens and Hub keys or clocks don't match. Ask whoever set up Hub." and nothing is saved → AC-6, AC-10
- [ ] Stop Hub (or point `HUB_URL` at a dead address): Send shows "Hub didn't answer. Nothing was saved. Try again." within about 10 seconds → AC-10
- [ ] `/staff/audit` shows one "Sent to Hub" row per send, with the staff member and the client → AC-9, AC-11
- [ ] As that client, Download my data: the file has `hubLink` with Hub's client id, outcome and date → AC-13
- [ ] `/privacy` has the Hub sentence under the contact purpose, with the same version and date as before → AC-12

## Commands

- [ ] `npm run test:e2e -- lens` in the Hub repo → 26 passed (signature, window, size, schema, create, link, race, rate limit) → AC-6 to AC-8
- [ ] `pnpm vitest run --project unit src/lib/hub.test.ts src/components/staff/hub-format.test.ts src/app/staff/hub-actions.test.ts` → all pass → AC-1 to AC-6, AC-9 to AC-11
- [ ] `pnpm test:integration` on a throwaway Neon branch → `hub.int.test.ts` passes (one audit row per link, guests never linked, cascade and set null) → AC-9, AC-11, AC-13
- [ ] Call Lens's `sendToHubAction` while signed out (or as a non staff account): it answers Not found and Hub receives nothing → AC-11

## Acceptance-criteria coverage

- AC-1: leads list and disconnected steps, `hub-format.test.ts`
- AC-2: contact off step, `hub-actions.test.ts`
- AC-3: dialog step, `hub-actions.test.ts` (refuses without `confirmed: true`)
- AC-4: name fallback step, `hub.test.ts`
- AC-5: note steps, `hub.test.ts`
- AC-6: wrong secret step, Hub e2e, `hub.test.ts`
- AC-7: send step, Hub e2e
- AC-8: existing client step, Hub e2e
- AC-9: send, status change and audit steps, `hub.int.test.ts`
- AC-10: wrong secret and Hub down steps, `hub.test.ts`, `hub-actions.test.ts`
- AC-11: signed out step, `hub-actions.test.ts`, `hub.int.test.ts`
- AC-12: privacy step
- AC-13: export step, `hub.int.test.ts`, `export-shape.test.ts`
