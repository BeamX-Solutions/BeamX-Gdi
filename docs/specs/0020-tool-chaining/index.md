# 0020. Tool chaining: next step and carried answers

**Date**: 2026-12-15
**Status**: In Progress

## Summary

When a Stellar or Beacon report is ready, BeamX suggests the natural next tool, Luna's marketing plan, with one tap. If the client goes ahead, Luna's first card proposes answers that BeamX found in the earlier run and its report, and the client confirms them before anything is saved. The next tool costs its usual price and starts in the same chat. The business profile (spec 0012) keeps doing its job, and this adds the richer answers that only an earlier run holds.

## Requirements

**User stories**:
- As a client who just validated an idea with Stellar, I want to go straight to a marketing plan for it without explaining the idea again.
- As a client who just got Beacon's advice, I want a marketing plan that starts from what Beacon already knows about my business.
- As a client, I want to see where each proposed answer came from, and change it.

**Acceptance criteria**:
- **AC-1**: Under a Stellar or Beacon report whose `report.status` is `ready` (never `partial` or `failed`), in the turn that streams it, a next step card suggests Luna. It shows Luna's name, its price in credits, a fixed sentence for the chain, and one fact from the report: Stellar's verdict and score ("Your idea scored 62 out of 100. Luna builds the plan to reach customers."), Beacon's weakest category ("Your weakest area is customer reach. Luna builds a plan for it."). The fact is read from the run's `scores` through the tool's scores schema; if that fails, the card shows without the fact.
- **AC-2**: In the same turn the report is ready, the assistant's message names the next step in one sentence.
- **AC-3**: Tapping the card sends a message that carries the source run. The server answers with the usual `startRun` approval card for Luna with today's price. The source run is set by the server from that message, never by the model. Approving starts Luna in the same chat.
- **AC-4**: When the chained run starts, the helper model reads the source run's answers and report and proposes answers for Luna's questions. They appear on the prefill card next to chat and profile facts, each labeled "From your Stellar report" or "From your Beacon report" (the label always shows, so a wrong source is easy to spot). Nothing is saved until the client confirms. A confirmed one is saved with source `run`.
- **AC-5**: A chat or profile fact for the same question wins over a carried answer (the client's own words are closer to the truth than an inference from a report).
- **AC-6**: When Luna starts without the card (the client asks in words), the latest finished Stellar or Beacon run of the account by `completed_at`, if it finished within the last 30 days, is the source, and carried answers are proposed the same way.
- **AC-7**: When the client has a completed Luna run started after the source run, the card says "You already have a marketing plan" with a link to it (a Luna run still in progress shows "Continue your marketing plan" instead), and a smaller "Make a new one" action that goes through AC-3.
- **AC-8**: Guests and clients without enough credits go through the existing start checks (the sign up card, the top up card). Afterwards, the source run is still attached to the start, and its owner check runs again against the account (after a guest signs up, ownership has moved).
- **AC-9**: If reading the source run fails (model error, timeout, nothing usable), Luna starts with chat and profile facts only, shows no error, and logs `chain_carry` with the outcome.
- **AC-10**: Only a finished run owned by the same account can be a source. Any other id in the message is ignored and the start goes on without a source.
- **AC-11**: The chained run records `source_run_id`. Deleting the source run clears the link and keeps the chained run and its answers.
- **AC-12**: Carried answers that the client confirms write to the business profile on completion like any confirmed answer (spec 0012, AC-5).

## Decision

**Chosen option**: Option 1: A next step card per report plus model read carry over through the existing prefill pipeline.

A pure table of chains drives the card, a run records the run it followed, and the existing known facts extraction gets a second input, the source run, with a new answer source `run`.

**Implementation skills**: `ai-sdk` (`vercel/ai`, `.claude/skills/ai-sdk/`) · `neon-drizzle` (`neondatabase/ai-rules`, `.claude/skills/neon-drizzle/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

## Feature design

**Data model sketch** (one migration):
- `tool_run.source_run_id`: uuid, null, FK `tool_run` ON DELETE SET NULL, indexed. The run this one followed.
- `answer_source` enum gains `run`. An answer with source `run` came from its run's `source_run_id`; the answer table needs no new column.

**Chains** (pure, in `src/tools/_kit/chains.ts` so tools stay independent): a readonly list of `{ from: toolId, to: toolId, sentence: (reportFact) => string, reportFact: (run) => string | null }`. First entries: `stellar → luna`, `beacon → luna`. The report fact comes from the run's stored scores (Stellar verdict and total; Beacon's lowest scoring category), never from a model.

**API surface**:

| Surface | Change |
|---|---|
| Report ready turn (`/api/chat`) | When the finished run's tool is a chain `from`, stream a `data-next-step` part `{ sourceRunId, toolId, price, sentence, existingRunId \| null }` after the report part. The instructions tell the assistant to name the next step in one sentence. |
| User message | The card's tap sends a user message ("Build my marketing plan") with a `data-chain` part `{ sourceRunId, toolId }`. |
| `/api/chat` with `data-chain` | The route resolves the part into a server held value on `ToolEnv` (like `env.owner`), after checking the source run (owner, finished, a chain `from` for `toolId`). `refineStartRun` writes the server field `sourceRunId` from `env`, as it writes `shownPrice`; the model never sees or sets it. A changed `sourceRunId` makes the approval stale, like a changed price. A failed check leaves the field out. |
| `startRun` execute | Checks the owner again against `env.owner.current`, then writes `source_run_id` in the same transaction as the credit hold (`startRunWithHold`), so a hold failure leaves no link. Without a field, it looks up the latest finished run of a chain `from` tool for this account (AC-6). |
| Prefill on start (`new` path) | Runs `extractKnownFacts` on the chat and, in parallel, `extractFromRun` on the source run. `prefillOffers` and `prefillOfferTitle` take a third `run` argument; the order per question is chat, then profile, then run. `AnswerSource` in the parts and the part schema gain `run`; each item carries its own label. |

**Carry over extraction** (`src/assistant/extract-run.ts`): input is the source run's visible answers in plain words (through `formatAnswer`) and its report text from a pure `reportText(content)` helper (titles and paragraphs of the blocks that parse with the report schema; anything else is skipped), with its own unit tests, fenced as data with `fenceData`, at most 12,000 characters. It uses the `helper` model role, the existing extraction schema for the target tool, a 15 second timeout and 4,096 output tokens (Luna has about 50 questions). It never throws; any failure returns no facts. Each proposed answer is checked with `parseAnswer` before it is offered. Usage is recorded like other helper calls.

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| next step card | tool name, price | the registry, `creditPrice` |
| next step card | report fact | the source run's stored scores through `chains.reportFact` |
| next step card | existing plan | latest run of the `to` tool by this account created after the source run completed |
| approval card | `sourceRunId` | the `data-chain` part, checked on the server; otherwise the latest finished `from` run (AC-6) |
| prefill item label | source tool name | the source run's tool via the registry |
| saved answer | source | `run` when the item came from the source run |
| profile write | facts | confirmed answers as in spec 0012 |

**Key invariants**:
- `source_run_id` points to a run of the same user whose tool is a chain `from` for this run's tool.
- The model never sets `sourceRunId`.
- Nothing carried is saved without the client's confirmation.

**Security model**: owner scoped reads only; the source run id from the client is untrusted and checked. Report text sent to the helper model is fenced as data.

**Critical test scenarios**:
- Happy path: finish Stellar, tap the card, approve, and the prefill card shows Luna answers "From your Stellar report"; confirming saves them with source `run`, verifies **AC-1**, **AC-3**, **AC-4**
- Precedence: the chat already says the budget; the chat fact wins over the run fact, verifies **AC-5**
- Failure: the helper times out; Luna starts with the normal prefill and no error, verifies **AC-9**
- Auth: a `data-chain` with another account's run id starts Luna with no source, verifies **AC-10**
- Already done: after a Luna run, the card links to it, verifies **AC-7**

## Build plan

Tracer Bullet: one chain (Stellar to Luna) end to end, then Beacon and the edges.

1. Migration: `tool_run.source_run_id` and the `run` enum value; queries to set it, read the latest finished `from` run, and find an existing `to` run, satisfies **AC-11**
2. Thin thread for Stellar to Luna: the chains table, the `data-next-step` card, the `data-chain` message, the server field on `startRun`, `extractFromRun` and the merged prefill with its label, saving source `run`, satisfies **AC-1**, **AC-3**, **AC-4**, **AC-5**
3. Beacon to Luna with its weakest category fact, and the assistant's one sentence, satisfies **AC-1**, **AC-2**
4. Edges: start by words (AC-6), already have a plan (AC-7), credit and sign up paths keep the source (AC-8), failure fallback and the `chain_carry` log (AC-9), owner checks (AC-10), profile write (AC-12), satisfies **AC-6** to **AC-10**, **AC-12**
5. Tests: unit tests for the chains table and the merge order, an assistant eval case for the carry over, and e2e for the card and the approval, satisfies **AC-1**, **AC-3**, **AC-4**

## Consequences

- Positive: Luna, the most expensive tool, gets easier to start, and its 50 questions shrink to confirmations.
- Positive: no new pricing or journey concept; it rides on the approval card, prefill card and profile that exist.
- Negative: one more helper model call per chained start.
- Risk: the model can infer a wrong answer from a report; confirmation and the chat first rule limit the harm.

## Follow-up

- More chains (for example any report to a consultation) are one entry in the chains table each.
- The report email and PDF could carry the next step later.

## Rationale

See [rationale.md](rationale.md).
