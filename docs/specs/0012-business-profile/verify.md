# Verify: Shared business profile · spec 0012 · updated 2026-11-29

_Steps derived from spec 0012 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Recorded during the build (2026-11-26)

- `e2e/profile-flow.spec.ts` (scripted fake model) passed on desktop light and phone dark: Beacon in one chat, a second Beacon in a new chat with "From your profile" on the prefill card, `/profile` showing "From Beacon", an industry edit ("You edited this"), and a removal; axe clean at each step.
- `beacon-flow.spec.ts`, `design.spec.ts`, `report.spec.ts`, `chat.spec.ts` still pass.
- The migration `0005_business_profile` is applied to the dev branch and the table is live.
- Not run locally on a throwaway branch: `src/db/queries/profile.int.test.ts` (no Neon API key here). CI runs it.

## Verified by /check verify (2026-11-29)

- Production build with the scripted fake model, desktop light, against the dev branch: two Beacons and a third partial one. The prefill offered the profile and Accept all saved `source = 'profile'` for all three answers without changing the profile. Each fact's `updatedAt` equals its answer's `updated_at`, and `sourceRunId` is the completed run. `/profile`, opened from the Account menu, read "From Beacon, 29 Nov" (Lagos day). Editing Industry to Restaurants read "You edited this, 29 Nov", and the first report's content and answers hashed the same before and after. Removing Years in business made the next Beacon offer "Food & Beverage" (from restaurants) and ask "How long has the business been running?" next. Deleting the account left 0 profile, user and run rows. Guest `/profile` showed the sign in note.
- AC-7 on the real model: after "My business is called Ada's Kitchen … about four years", Beacon's card read "What I already know", with name and "3-5 years" "From our chat" and Industry "From your profile".
- `pnpm test` passed locally (1288). On the merge of #46, CI's integration job passed `profile.int.test.ts` (8 of 8, including the guest merge, newer wins), and its e2e job passed `profile-flow.spec.ts` with axe at all four sizes and themes.
- The guest merge was checked through the integration test, not the UI: a guest's 30 starter credits can't pay for Beacon (150), so a guest builds no profile facts in normal use.

## UI / manual

- [x] Finish Beacon, then start Beacon in a new chat → the prefill card is titled "From your profile" with the business name, industry and years → AC-5, AC-6
- [x] Accept all → those answers save with `source = 'profile'` and complete without rewriting the profile's dates → AC-5
- [x] When the chat also mentioned a fact, the card is titled "What I already know" and each item says "From your profile" or "From our chat" → AC-7
- [x] Account menu → "Business profile" opens `/profile` with each fact, its value in words and "From Beacon, <day>" → AC-8
- [x] Edit Industry → pick "Restaurants" → the row shows "Restaurants" and "You edited this, <day>"; a past Beacon report is unchanged → AC-8, AC-9
- [x] Remove a fact → the row disappears; the next Beacon asks that question → AC-8
- [x] As a guest, `/profile` shows the sign in note; after signing up, the guest's facts are on the account's profile → AC-8, AC-10
- [x] Delete the account → its profile row is gone → AC-11

## Value sourcing

- [x] A fact's `updatedAt` is the answer's own `updated_at`, and `sourceRunId` is the completed run → AC-5
- [x] An answer with `source = 'profile'` writes nothing; a later client answer replaces the fact → AC-5
- [x] Beacon "1-3 years" is not offered to a question with 1-2 / 3-5 buckets; Luna style "3-5 years" is read by Beacon as "3-5 years" (`facts.test.ts`) → AC-3
- [x] A stored "restaurants" is offered to Beacon as "Food & Beverage"; Beacon's "Food & Beverage" is not offered to a question without that exact option; "Other" stores nothing → AC-4
- [x] The guest merge keeps the newer fact per key (`profile.int.test.ts`) → AC-10
- [x] "<day>" uses the Lagos day (`profile-rows.test.ts`) → AC-8

## Commands

- [x] `pnpm test` → all pass (catalog, mappings, editors, prefill merge, rows, card labels) → AC-1 to AC-8
- [x] `pnpm test:integration` on a throwaway Neon branch → `profile.int.test.ts` passes → AC-5, AC-8 to AC-11
- [x] `ENABLE_DESIGN_PAGE=true pnpm build && pnpm e2e` → `profile-flow.spec.ts` and the "Business profile" block on `/design` pass axe → AC-6 to AC-9

## Acceptance criteria coverage

- AC-1 to AC-4: `facts.test.ts`, the contract round trip check · AC-5: `profile.int.test.ts`, `readers.test.ts` (`runFacts`) · AC-6, AC-7: `prefill.test.ts`, `ai-turn.test.ts`, `prefill-origin.test.ts` · AC-8, AC-9: `profile-rows.test.ts`, `facts.test.ts` (editors), `profile-flow.spec.ts` · AC-10, AC-11: `profile.int.test.ts` · AC-12: `questions.test.ts` (Beacon; Luna with #12)
