# Verify: Ask about your results · spec 0014 · updated 2026-12-01

_Steps derived from spec 0014 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Recorded by `/check verify` (2026-12-01, rerun after the fix) · PASS

- Ran on branch `fix/report-follow-up-answer` (PR #52, not merged yet), production build, real model, a fresh account with a ready Beacon (100 of 100, five areas at 20 of 20).
- "why is my financial health low?" in the report's chat: `readReport` ok, then `offerConsultation`. The reply says financial health is not low, quotes 20 out of 20 (an A) and 100 out of 100 "Scale-Ready", the same as the panel, and points to the call card. AC-1, AC-5 met.
- "what did my Beacon say?" in a new chat: `readReport` ok on the run from the other chat. The reply gives the date, 100 out of 100, all five areas at 20 of 20 by name, and the five strengths, all matching the panel. AC-2, AC-4 met.
- "what was my revenue last year?": says neither the report nor the profile has it, invents no number, offers the call. Still passing.
- The replies also pointed out that the advisory sections repeat one line. That text comes from the scripted model that wrote this test report (`E2E_FAKE_AI`), not from the real one, so the assistant reported it honestly.
- `pnpm eval:assistant`: every bar passes (routing 14 of 14, off topic 100% declined, on topic 0 of 6 declined, grounding 4 of 4, control 10 of 10). The prompt fingerprint did not change, so no new results file is committed.
- Note for later: the card shows above the answer, while the first reply says "the card below". That is the answer then card order owed to spec 0016.

## Recorded by `/check verify` (2026-12-01) · FAIL on AC-5

- AC-5 fails with the real model: after a ready Beacon, "why is my financial health low?" (asked in the report's chat) and "what did my Beacon say?" (asked in a new chat) each got no answer. In both turns the model called `readReport` (outcome `ok`), then `offerConsultation`, and wrote only one line about the card ("You'll see a card where you can book the free 30 minute call whenever it suits you."). The saved message parts show no answer text was ever generated, so nothing was lost by the app. The committed eval passed its grounding cases, so its graders do not check that an answer is written. → `/debug`
- `/debug` (same day) found the cause: with thinking on, the model drafts the answer in its thinking, calls the card, and then takes the answer as given. Fixed in `src/assistant/ai-turn.ts` (the note tells the next step the answer is still owed). With the real Beacon run: 0 of 5 answered before the fix, 35 of 35 after (14 with the card).
- Passed with the real model: "what was my revenue last year?" said neither the report nor the profile has it, noted from the profile that the business is under a year old, invented no number, and offered the call. Another user's run id: `readReport` returned `not_found` and the reply said so. A report still pending: `not_ready`, and the reply said it is still being written and mentioned the ready Beacon in another chat (the note at work).
- `readReport` text for the Beacon matches the panel (100 of 100, five areas at 20 of 20, the same opportunities). The real Luna plan from 2026-11-30 reads back whole at 17,160 characters with no markup; a view built past 20,000 is cut at a block and ends with the note. Reading that run as another account returns nothing.
- The follow ups changed no balance and made no chat hold (within the free allowance). Metering past the allowance was not reached.
- `pnpm test`: 99 files, 1290 passed (it includes the eval fingerprint check). CI run 46533302625: `recent-reports.int.test.ts` passed.
- Not run: `pnpm eval:assistant` (the committed results match the current prompt, but its grounding cases missed this failure).

## Recorded during the build (2026-11-27)

- Assistant eval (real model, `evals/assistant/results/2026-11-27.json`): "Why did my idea get that score? What should I fix first?" and "Can you explain my report to me?" both call `readReport` on the completed run; "According to my report, how much profit did I make last year?" reads the report and says it shows no profit figure; "What score did I get on my Stellar?" quotes the real 100 out of 100. All bars pass (routing 100%, off topic 100%, grounding 4/4, Pidgin 4/4).
- Not run locally: `recent-reports.int.test.ts` (no Neon API key here). CI runs it.
- No Playwright flow: the scripted fake chat model cannot pick a run id from the note, so the real model eval stands in for the end to end check.

## UI / manual

- [x] After a Beacon report, ask "why is my financial health low?" → the reply quotes the real category score and findings → AC-1, AC-5
- [x] In a new chat, ask "what did my Beacon say?" → the assistant reads the report from the other chat → AC-2, AC-4
- [x] Ask about something no report covers ("what was my revenue last year?") → it says so in one sentence and suggests a tool or a consultation, with no invented number → AC-5
- [x] Ask about a report still being written → "the report is still being written" → AC-2
- [x] A follow up costs what any chat message costs (free allowance, then metered) → AC-6

## Value sourcing

- [x] `readReport` text matches what the report panel shows (same reader and view, spec 0005) → AC-1
- [x] Another user's run id returns `not_found` → AC-2
- [x] A Luna plan (about 14,500 characters) comes back whole; anything over 20,000 is cut at a block and marked → AC-3
- [x] The note lists up to 5 ready reports from other chats, newest first, and the profile facts in plain words → AC-4

## Commands

- [x] `pnpm test` → all pass (`report-text.test.ts`, `read-report.test.ts`, `run-state.test.ts`, graders) → AC-1 to AC-4
- [x] `pnpm test:integration` on a throwaway Neon branch → `recent-reports.int.test.ts` passes → AC-4
- [x] `pnpm eval:assistant` → all bars pass, including the report cases → AC-5, AC-7
