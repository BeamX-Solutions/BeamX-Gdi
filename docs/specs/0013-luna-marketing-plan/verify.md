# Verify: Luna marketing plan in chat · spec 0013 · updated 2026-12-01

_Steps derived from spec 0013 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Recorded during the build (2026-11-27)

- `e2e/luna-flow.spec.ts` (scripted fake model) passed on desktop light and phone dark: Luna proposed at 500 credits, 15 cards, leave the chat and come back, the other 35 cards (multiple choice, long text, the skippable website), all five phases written one call at a time, the ready plan, a reload. `beacon-flow`, `profile-flow`, `design`, `report` and `chat` specs still pass.
- Real model run of the five phases (the app's own prompts, schemas and checks, run directly because `api.vercel.com` was unreachable from this machine, which blocked the browser's bot check): every phase on `claude-sonnet-5-5` passed its checks on the first try, with no repair. Analysis took 27 s and 2,672 output tokens, core 22 s and 2,815, overview 14 s and 1,781, operations 18 s and 1,690, assets 15 s and 1,629. The slowest phase used about a fifth of its 135 s timeout. Money came out in naira from the Nigerian answers.
- Assistant eval (`evals/assistant/results/2026-11-26-2.json`) with Luna registered: routing 100% (14/14, "I need a marketing plan for my restaurant" goes to Luna), off topic 100%, no on topic declines, Pidgin 4/4.
- Migration `0006_report_partial` is applied to the dev branch.
- Not run locally on a throwaway branch: the `partial reports` cases in `report-phases.int.test.ts` (no Neon API key here). CI runs them.
- Not yet run in the browser with real models: the whole flow end to end. Run it once `api.vercel.com` is reachable (start `pnpm start` without `E2E_FAKE_AI`, then `npx playwright test e2e/luna-flow.spec.ts --project=desktop-light`).

## Rechecked by `/check verify` (2026-12-01) · PASS

- On `main` after #50 (`b8f0400`): `pnpm test` 99 files, 1290 passed; the build passed.
- AC-2 in the browser (fake model, desktop light and phone dark): the website card shows Skip; a tap saves `""` (read from `tool_run_answer`) and the thread shows "Skipped". The 7 long text questions in the first two squares show a text area, and a two line answer is saved with its line break; business name stays a one line input. axe found nothing on either card. The run then went on to all 50 answers and a ready plan (one attempt).
- `luna-flow.spec.ts` passed again on desktop light and phone dark.
- Still not checked at run time: the phase token budgets (no test asserts them).

## Recorded by `/check verify` (2026-11-30) · FAIL on AC-2

- AC-2 fails in the browser: the `text` case of `toView` in `src/assistant/card-flow.ts` drops `multiline` and `optional`, so the card the client sees has neither. The 10 long text questions show a one line input, and the website card has no Skip button. The saved `data-question` part for `business-website` (conversation `01a22e72…`) carries no `optional` key. The fake model flow did not catch it: `answerEveryCard` fills any text box and never looks for Skip, so the 2026-11-27 note above about "the skippable website" was not true in the browser. → `/debug`
- `pnpm test`: 99 files, 1289 passed. `pnpm e2e` for `luna-flow`, `design` and `report`, on the fake model, in all four layouts: 100 of 100 passed. CI on the #48 merge (run 46302524132): `report-phases.int.test.ts` 12 of 12 on a throwaway Neon branch, `luna-flow.spec.ts` passed in all four layouts.
- Real model run in the browser (run `01a22e7b…`, desktop light): "I need a marketing plan for my restaurant" got "Start Luna?" and "This uses 500 credits." The model offered "From our chat: Restaurants & Food Service". The progress line moved from "Your business · Area 1 of 10 · Question n of 12" to "Referral System & Advocacy · Area 10 of 10". Leaving at area 2, question 5 of 7 and coming back showed the same card (16 answers saved).
- Phases: the panel ticked one step at a time (Studying your business Done, then Mapping your customer journey In progress). The tab was closed with `analysis` and `core` saved, and the report stayed `partial` with those two for 60 s with no one watching. Reopening with a bad API key started phase three, which failed (attempt 1, the saved phases unchanged by hash). With the key back, Retry ran overview, operations and assets (attempt 2) and the report went `ready`. `ai_usage` shows `analysis` and `core` only under attempt 1, so they were not run again. Every phase ran on `claude-sonnet-5-5`. The hold was charged 500, leaving a balance of 280.
- The ready plan showed the nine headings in order, with no "**" and no em or en dashes; the roadmap has PHASE 01, 02 and 03 with 7 steps each (from the saved content). axe found nothing, and a reload kept the plan.
- Fake model then bad key (run on a second account): after a Beacon run, Luna's first card was "From your profile" with business name, Retail and "Less than 1 year". Accept all saved 3 answers from the profile, and 47 cards made 50. Three failures (attempts 1, 2, 3): Retry twice, then "Your credits were returned." with no Retry. The 500 hold was `released`/`report_failed` and the ledger has no Luna charge.
- Not checked at run time: the phase token budgets (no test asserts them, only the code says so).

## UI / manual

- [x] "I need a marketing plan for my restaurant" → "Start Luna?" with "This uses 500 credits." → AC-1, AC-13
- [x] Cards show "Your business · Area 1 of 10 · Question 4 of 12", then "<square> · Area n of 10 · Question i of k" → AC-3
- [x] Long text questions show a text area; the website card has Skip, and a skipped answer shows "Skipped" → AC-2
- [x] Leave the chat after a few squares and come back → the open card waits; nothing answered is asked again → AC-4
- [x] After the last card the panel ticks one step at a time ("Studying your business" … "Preparing your templates and ROI") → AC-6, AC-8
- [x] Close the tab after two steps, reopen the chat → the plan continues from step three → AC-9
- [x] The ready plan shows: Executive Summary, The Customer Journey, Strategic Insights, Risks and Positioning, Implementation Roadmap (three phases), Resources and Budget, Key Performance Indicators, Templates and Tools, Investment and ROI; no "**" and no em or en dashes → AC-11
- [x] After Beacon (#9 built), Luna's first card is a prefill offering business name, industry where it maps, and years where it maps → AC-12
- [x] Force a phase failure (for example a model outage) → Retry resumes at that phase, the saved phases are not rerun, and the third failed call returns the 500 credits → AC-7
- [x] `/design`: "Luna, two of five phases written" and "Ready, Luna" pass axe in both themes → AC-8, AC-11

## Value sourcing

- [x] Each claim of a `partial` report keeps `attempts`; only a failed call's Retry adds one (`report-phases.int.test.ts`, `report-runner.test.ts`) → AC-7
- [x] Two POSTs at once on a partial report start the phase once; the other gets `already_generating` → AC-7
- [x] The panel POSTs once per new done count (`claimKey`, `report-panel-state.test.ts`) → AC-8
- [x] The prompts carry the website as an address only, never fetched → AC-14
- [x] Every Luna phase uses `report_long` (`claude-sonnet-5-5`, low effort), and 2 × 135 s fits the 280 s call budget (contract check) → AC-10, AC-15
- [ ] The phase token budgets match the standalone (12000, 12000, 10000, 9000, 9000) → AC-5

## Commands

- [x] `pnpm test` → all pass (questions, links, completeness, prompts, checks, view, runner, panel) → AC-1 to AC-12
- [x] `pnpm test:integration` on a throwaway Neon branch → the partial report cases pass → AC-6, AC-7
- [x] `ENABLE_DESIGN_PAGE=true pnpm build && pnpm e2e` → `luna-flow.spec.ts` passes → AC-13

## Acceptance criteria coverage

- AC-1 to AC-5, AC-11, AC-12: `luna.test.ts` · AC-2: `answer-schema.test.ts`, `validate.test.ts` · AC-6, AC-7: `report-runner.test.ts`, `report-phases.int.test.ts` · AC-8, AC-9: `report-panel-state.test.ts`, `luna-flow.spec.ts` · AC-10: `contract.test.ts` · AC-13: `luna-flow.spec.ts`, eval results · AC-14, AC-15: `luna.test.ts`, the real model run above
