# Review, feat/cheaper-models, 2026-12-02

**Reviewed by**: Sonnet 5.5 (author on Sonnet 5.5)
**Scope**: 10 files, branch vs main
**Verdict**: Approve with nits

## Summary
Moves chat to Sonnet 5.5 and known facts extraction to Haiku 5.5, adds a `refusalFallback` flag so `fallbacks: "default"` is only sent for models that have one, gives the eval judge its own Opus pinned role, and adds the Haiku 5.5 price. The change is small, typechecks, and every model id in use has a price entry. The only issues are stale docs and thin evidence for the Haiku extraction swap.

## Minor
### 🟡 Spec 0006 AC-13 and role table are now stale, `docs/specs/0006*/index.md:33`
**Problem**: AC-13 still says `chat` and `helper` are `claude-opus-5-5` at effort low, and the module table (line 54) lists roles chat, helper, report only. The code and `models.test.ts` now say Sonnet 5.5, Haiku 5.5, plus a `judge` role.
**Why it matters**: The spec is the source of truth and now contradicts the tests that cite it.
**Suggested fix**: Run /sync or /architect to update AC-13, the role list and the `ModelConfig` shape.

### 🟡 Judge doc comment still says `helper` role, `evals/assistant/judge.ts:3`
**Problem**: The header says "on the `helper` role"; the judge now runs on `judge`.
**Why it matters**: Misleading, and the author updated the same wording in graders.ts and AGENTS.md.
**Suggested fix**: Change the comment to the `judge` role.

### 🟡 Haiku extraction validated on only 5 cases, `evals/assistant/results/2026-12-01.json`
**Problem**: Extraction going to Haiku rests on 5/5 eval cases (one run). Extraction feeds run inputs for paid reports, so a silent miss yields wrong report inputs.
**Why it matters**: Cheap to swap but hard to notice when wrong.
**Suggested fix**: Add a few more extraction cases (Pidgin, numbers, multi value options) before relying on it, or watch extraction failure rates in `ai_usage` after deploy.

### 🟡 No direct test of Haiku or Sonnet prices, `src/lib/ai-cost.ts:24`
**Problem**: `models.test.ts` only checks a price exists for each id. No test pins the new Haiku or Sonnet numbers through `costUsd` (no `ai-cost.test.ts` found).
**Why it matters**: A wrong price silently skews the spend cap and credit metering. Haiku 0.1/0.5 with cacheRead 0.01 and cacheWrite 0.125 (1.25x input) is internally consistent, and Sonnet 2/10 and Opus 4/20 match the stated halving. I could not check Anthropic's live pricing page here; the figures are as recorded in the repo.
**Suggested fix**: Add a small `costUsd` unit test for each model with a known token mix.

## Nits
- ⚪ `src/lib/ai-cost.ts:19` comment notes Haiku's up to 100K prompt tier; no guard exists if a prompt exceeds it (extraction windows are 30 messages, so unlikely).
- ⚪ `src/assistant/models.test.ts` "never sends fallback on Haiku" tests config only; the `ai-turn` test covers the send path with a mock, not the real `resolveModel`.
- ⚪ `evals/assistant/run.ts:386` `helper` model is still resolved and recorded though the judge no longer uses it; fine, it records the extraction model.

## Strengths
- `refusalFallback` is a required field on `ModelConfig` with `satisfies Record<AssistantRole, ModelConfig>`, so a new role cannot forget it; the test around `fallbacks` is behavioral (inspects provider options actually sent).
- Eval judge pinned to Opus so a cheaper model cannot weaken grading; the commit message documents eval evidence and the rejected Haiku-as-chat result honestly.
- Model ids stay only in `models.ts`; `modelIds` derives from the config so the price coverage test follows automatically.

## Test coverage
Unit coverage is adequate for the new branching: fallbacks on/off in `ai-turn.test.ts`, role configs and price presence in `models.test.ts`. Gaps: no price value tests (see above). Typecheck passes. I did not run the Vitest suite.
