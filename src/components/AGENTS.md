# Components

## Overview

Shared UI for the whole workspace, built in spec [0003](../../docs/specs/0003-design-system-ui-foundation/index.md) and written up in [DESIGN.md](../../DESIGN.md). Everything here renders from props and fixture data; no component reads the DB, calls AI, or reads env. Routes in `src/app/` import from here.

## Folders

| Folder          | Owns                                                                                                                                                                                                                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui/`           | shadcn primitives (Radix base), touch sizes raised to 44px. Add new ones with the `shadcn` CLI, then restyle with tokens only                                                                                                                                                                   |
| `ai-elements/`  | AI Elements parts (conversation, message, shimmer, suggestion), restyled with tokens                                                                                                                                                                                                            |
| `workspace/`    | The shell (`WorkspaceShell`, header, history rail, report panel and sheet), `Thread`, `Composer`, `RunProgressBar`, theme toggle                                                                                                                                                                |
| `answer-cards/` | The four card kinds from one `QuestionView` shape, the answered bubble, and pure helpers (`format-answer`, `validate`, `progress-label`)                                                                                                                                                        |
| `report/`       | Score header, verdict badge, category bars, advice list, report section, skeleton, with pure `bar-math` and `verdict`                                                                                                                                                                           |
| `credits/`      | The credit chip and the money cards (confirm, approval, short balance, stop), the Buy buttons (`buy-packs.tsx`, `useBuy` in `buy.ts`, which takes the checkout Server Action as a prop so components never import from `src/app`), the `/credits` history and banners, copy in `credit-copy.ts` |
| `feedback/`     | `ErrorCard` for the four expected failure kinds, copy in `error-copy.ts`                                                                                                                                                                                                                        |
| `consultation/` | The strategy call card and its Calendly dialog (spec 0016); pure state and words in `consultation-state.ts`. Only Calendly's origin may say a call is booked, and the webhook confirms it                                                                                                       |
| `auth/`         | The auth dialog (sign up, code, password, sign in, reset), the header account menu, the delete account dialog, the save prompt card; copy in `auth-copy.ts`                                                                                                                                     |
| `legal/`        | The policy page body (`LegalDocumentView`), the "you agree to our Terms and Privacy notice" small print (`PolicyNotice`), the updated terms card (its Server Action comes in as a prop) and the `/design` gallery (spec 0017). Policy links open in a new tab so a chat or form is never lost   |
| `profile/`      | The business profile page's list (`ProfileList`, edit with the real answer cards, remove) and its pure `profile-rows` (spec 0012)                                                                                                                                                               |
| `fixtures/`     | Typed mock data for every state, used by `/design`, Vitest, and Playwright                                                                                                                                                                                                                      |
| `landing/`      | The public landing page (spec 0018): `LandingPage` and its sections, server rendered; copy and the credit price line in `landing-copy.ts`, the product preview drawn with the real bubbles and report parts on `fixtures/landing.ts`                                                            |

## Conventions

- Style only with tokens from `DESIGN.md` (CSS variables in `src/app/globals.css`). No hex, `rgb`, `oklch`, or Tailwind palette colors; `pnpm check:colors` fails CI on one.
- A new token goes in `globals.css` and `DESIGN.md` together; `design-tokens.test.ts` checks the names match.
- A verdict is never color alone: always the icon plus a text label (`VerdictBadge`). Error cards use neutral and destructive tokens, never verdict colors.
- Logic lives in small pure `.ts` files beside the component, each with a Vitest test (`*.test.ts`); components stay thin.
- One layout tree at a time: `useIsDesktop` picks desktop (rail, chat, resizable panel) or phone (drawer, sheet). Never render both and hide one with CSS.
- Every tap target is at least 44 by 44px (inline text links are exempt). Animations must stop under reduced motion. The global rule in `globals.css` covers CSS animations and transitions only, so anything animated from JavaScript must check `prefers-reduced-motion` itself.
- The live chat is `workspace/chat.tsx` (the `useChat` client, spec 0007); what the thread shows comes from the pure `chat-view.ts`, so thread rules (which card is live, busy and limit notices, Send again) get a Vitest case there.
- A new chat starts at `/new`. `/` shows the workspace only to a visitor with a session cookie (otherwise the landing page), so a link that must open the chat points at `/new`; Sign in from outside the chat uses `SIGN_IN_HREF` (`/new?auth=sign-in`) from `auth/auth-link.ts`.
- The landing page ships no chat code: it imports `Message` and `MessageContent` from `ai-elements/message-bubble.tsx` (no `"use client"`, no markdown renderer), never `message.tsx`, and its links into the chat set `prefetch={false}` so they do not pull the chat bundle.
- The thread owns the only polite live region (`announce.ts`); do not add another.
- The report panel draws a tool's `preview` blocks (spec 0011) above the skeleton or error card, and POSTs once per pending report and once per new `partial` state (`claimKey`, spec 0013). The preview uses `data-testid="report-preview"`, the ready report `report-view`.
- A text answer card may be `multiline` (a text area) or `optional` (a Skip button that saves `""`, shown as "Skipped"); the chat part schema in `assistant/part-schemas.ts` must list any new question view field, since `z.object` drops unknown keys.
- A new shared component or state also gets a showcase on `/design` (`src/app/design/`) and, for a key flow, a Playwright check in `e2e/`.

## Commands

- `pnpm test` runs the pure helper tests and the token check.
- `SKIP_ENV_VALIDATION=1 ENABLE_DESIGN_PAGE=true pnpm build && pnpm e2e` runs the axe scans, keyboard walks, and layout checks at 360 and 1280px in both themes.

## Agent skills

- [shadcn](../../.claude/skills/shadcn/): `shadcn-ui/ui`, adding and styling primitives
- [ai-elements](../../.claude/skills/ai-elements/): `vercel/ai-elements`, chat UI parts
- [playwright-cli](../../.claude/skills/playwright-cli/): `microsoft/playwright-cli`, driving the e2e checks

_Drafted by /sync from the introducing change, worth a quick human pass._
