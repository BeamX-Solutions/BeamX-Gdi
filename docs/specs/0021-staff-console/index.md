# 0021. Staff console

**Date**: 2026-12-15
**Status**: In Progress

## Summary

BeamX staff get a private area at `/staff` in the same app. Staff can find a client by email or name, see their runs and reports, credits, payments and bookings, and correct credits with a reason. Staff are the accounts listed in an environment variable. Viewing changes nothing, and every staff view and change is written to a durable audit table. Guest links and account deletions now write there too, which closes the audit gap that spec 0002 left open for launch.

## Requirements

**User stories**:
- As BeamX staff, I want to look up a client before their consultation so that I know their reports and scores.
- As BeamX staff, I want to fix a client's credits from a page, with a reason, instead of running a script.
- As a client, I want every staff access to my data recorded.

**Acceptance criteria**:
- **AC-1**: Only a signed in, non guest account with a verified email listed in `STAFF_EMAILS` can open any `/staff` page or action. Everyone else gets the not found page (the console's existence is not revealed): a signed out visitor gets a real 404 status from `src/proxy.ts`, which reads the cookie name only; a signed in non staff visitor gets the same page with `noindex`, at status 200, because under Cache Components only the proxy can set a status before the shell streams (engineer pick, 2026-12-15). A signed in non staff attempt writes a `staff_denied` audit row, at most one per user per hour; a signed out visitor writes nothing.
- **AC-2**: `/staff` has a search box that matches the start of an account's email or name, case insensitive, at least 2 characters (`%` and `_` are escaped), signed up accounts only (no guests), 20 results a page by cursor, newest first, with email, name, sign up date and credit balance ("None" when the client has no credit account).
- **AC-3**: `/staff/clients/<id>` shows the client's email, name and sign up date, their runs (tool, status, date, score, newest first, paginated by 20), credit balance with the ledger (paginated by 20), Paystack payments (amount, status and date, never the reference), and consultation bookings with their status. Lists page by cursor.
- **AC-4**: Opening a run shows its report exactly as the client sees it (the shared report view), read only. The run must belong to the client in the URL, otherwise 404. Chats are not shown.
- **AC-5**: A credit correction adds or removes between 1 and 2,000 credits, needs a reason of at least 10 characters, and shows a confirm step with the new balance and the credits on hold before it saves. A client with no credit account gets one opened first with the starter grant, as the script does, and the confirm step says so. A removal that would take the balance below what is on hold is refused with a message naming the held amount (this also catches a race between confirm and save). It uses the same SQL as `pnpm credits:adjust` (spec 0004 AC-17), with the staff member's user id as actor (rows from the script keep an email).
- **AC-11**: Submitting the same correction twice saves one ledger entry and one audit row; the repeat shows the current balance.
- **AC-6**: Every staff render of a client page (`staff_view_client`) or a report (`staff_view_report`) writes one `audit_event` row in the same `db.batch` as its reads; if the audit write fails, the page does not show (a refresh writes another row, which is accepted). Every credit correction (`staff_credit_adjust`, with amount and reason) writes its audit row in the same statement as the ledger entry, so a refused change writes none.
- **AC-7**: Guest links (`guest_link`) write an `audit_event` row in the `linkGuestAccount` batch. Account deletions (`account_delete`) write theirs in Better Auth's `user.deleteUser.beforeDelete` hook, just before the delete (Better Auth runs the delete itself, so the two cannot share a batch). Rows hold ids and counts, never content.
- **AC-8**: `/staff/audit` lists audit rows newest first, 50 a page, filterable by staff member and by client.
- **AC-9**: Audit rows outlive the accounts they mention, hold no content (only ids, amounts, counts, the reason), and a daily cleanup deletes rows older than 2 years.
- **AC-10**: Staff pages are never cached or indexed (`noindex`, dynamic rendering), and are not linked from any client page.

## Decision

**Chosen option**: Option 1: `/staff` routes in this app, an email allowlist in env, read only views, one guarded credit action, and a durable audit table.

**Implementation skills**: `neon-drizzle` (`neondatabase/ai-rules`, `.claude/skills/neon-drizzle/`) · `shadcn` (`shadcn-ui/ui`, `.claude/skills/shadcn/`) · `better-auth-security-best-practices` (`.claude/skills/better-auth-security-best-practices/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`) · `playwright-cli` (`microsoft/playwright-cli`, `.claude/skills/playwright-cli/`)

## Feature design

**Data model sketch** (one migration):

New enum `audit_action`: `staff_view_client`, `staff_view_report`, `staff_credit_adjust`, `staff_denied`, `guest_link`, `account_delete`.

New table `audit_event`:

| Column | Type | Rules |
|---|---|---|
| `id` | uuid | primary key |
| `at` | timestamptz | not null, default now, indexed |
| `actor_user_id` | uuid | null (null for system events), no FK, indexed |
| `action` | `audit_action` | not null |
| `subject_user_id` | uuid | null, no FK, indexed |
| `target_id` | uuid | null, a run, report or ledger entry id |
| `reason` | text | null, at most 500 characters |
| `details` | jsonb | not null, default `{}`, amounts and counts only, checked with Zod per action |

No foreign keys, so rows survive account deletion (they hold ids, never content).

**Staff check** (`src/auth/staff.ts`): `isStaff(user)` is pure: true when the user is not anonymous, `emailVerified` is true, and the lowercased email is in `env.STAFF_EMAILS` (optional, comma separated, trimmed, lowercased, empties dropped, default empty so the app boots with no staff). `requireStaff()` reads the user fresh from the database (not the cookie cached session, and not the request cached `pageSessionUser`), so an email change or lost verification takes effect at once. The `/staff` layout calls `connection()` and awaits `requireStaff()` before any streamed content, so `notFound()` returns a real 404 status; the Server Action calls `requireStaff()` again, because an action is a public POST. The layout sets `noindex` metadata and an `X-Robots-Tag: noindex` header. `src/proxy.ts` also matches `/staff` and `/staff/:path*`, to return the real 404 to a visitor with no session cookie (AC-1).

**Surfaces**:

| Route or action | Reads or writes | Audit |
|---|---|---|
| `/staff` (search) | `staff.searchClients(prefix, page)` | none |
| `/staff/clients/[id]` | client, runs, ledger, payments, bookings in one `db.batch` | `staff_view_client` |
| `/staff/clients/[id]/runs/[runId]` | the run and its report, shared report view | `staff_view_report` with `target_id` |
| Server Action `adjustCredits({ clientId, amount, reason, key })` | `ensureAccount`, then `adjustStatements(userId, amount, reason, actor, key)`, the SQL split out of `credits.adjust` (which the script keeps using with a fresh uuid). The ledger insert uses idempotency key `adjust:<key>`; the balance update runs only when no ledger row has that key, a racing duplicate fails on the unique key and rolls back whole (both are reported as a replay), and the audit row is `INSERT ... SELECT` from the inserted ledger row, so a repeat or a refusal writes no audit. `key` is a uuid made on the form's first Review (never during render, so the page still prerenders) and kept until a save succeeds | `staff_credit_adjust` with `{ amount, newBalance }` |
| `/staff/audit` | `audit.list({ actor?, subject?, page })` | none |
| the `audit` job in the daily `/api/cron/billing` call (one cron, so `vercel.json` does not change) | deletes rows older than 2 years | none |

The search uses a new index on `lower(email) text_pattern_ops` and `lower(name) text_pattern_ops`. Queries live in `src/db/queries/staff.ts` and `src/db/queries/audit.ts`; staff queries take the client id explicitly and are the only queries allowed to read another user's rows, so they are named and kept apart from the owner scoped layer.

**Value sourcing**:

| Value | Source |
|---|---|
| who is staff | `env.STAFF_EMAILS` and the Better Auth session (`isAnonymous`, `emailVerified`, `email`) |
| search results, balance | `user` table and the credits balance query |
| runs, scores, reports | `tool_run`, `report` through the tool readers in the registry |
| ledger, payments, bookings | the credits, payments and consultations tables |
| new balance on the confirm step | current balance plus the amount, computed in the form and checked again by `credits.adjust` |
| audit actor | the staff user's id from `requireStaff()` |
| audit retention | fixed: 2 years |

**Key invariants**:
- No `/staff` read or write runs before `requireStaff()` passes.
- Viewing never changes client data; the credit correction is the only write.
- A credit correction and its audit row commit together or not at all.
- Audit rows hold no message, report or file content.

**Security model**: staff are an allowlist of verified, signed in accounts; removing an email from `STAFF_EMAILS` and redeploying removes access. Staff can read any client's runs, reports, credits, payments and bookings, never chats or files. Every access is audited (NDPA accountability). The privacy notice already covers staff access for support; if it does not, a line is added and `privacyVersion` bumped.

**Configuration required**:
- `STAFF_EMAILS`: comma separated staff emails, read through `src/lib/env.ts`, listed in `.env.example`, set in Vercel for Production and Preview.

**Critical test scenarios**:
- Happy path: staff search "ada", open the client, open a report, correct +100 credits with a reason; the audit page shows three rows, verifies **AC-2** to **AC-6**, **AC-8**
- Auth: a signed in client, a guest and a signed out visitor all get 404 on `/staff`; the client's attempt is audited, verifies **AC-1**
- Money: removing more than the balance less holds is refused and writes nothing; a double submit saves one entry and one audit row, verifies **AC-5**, **AC-11**
- Staleness: removing an email from the list, or changing a staff email, blocks the next page load, verifies **AC-1**
- Compliance: linking a guest and deleting an account each write one audit row that survives the deletion, verifies **AC-7**, **AC-9**

## Build plan

Tracer Bullet: the guard, one page and the audit row first, then the rest.

1. Migration for `audit_action` and `audit_event`; `audit.record` and `audit.list` queries with integration tests, satisfies **AC-6**, **AC-9**
2. `STAFF_EMAILS` in env, `isStaff` and `requireStaff`, the `/staff` layout with `noindex`, and the search page, satisfies **AC-1**, **AC-2**, **AC-10**
3. Client page and the report view, each writing its audit row, satisfies **AC-3**, **AC-4**, **AC-6**
4. Split `adjustStatements` out of `credits.adjust`; the credit correction Server Action with the confirm step, the key and the audit row in the same statement, satisfies **AC-5**, **AC-6**, **AC-11**
5. Guest link and account delete write audit rows in their batches; the audit page; the daily cleanup cron, satisfies **AC-7**, **AC-8**, **AC-9**
6. Tests: unit tests for `isStaff` and the details schemas, e2e for the 404 paths and the happy path with a staff account, satisfies **AC-1** to **AC-6**

## Consequences

- Positive: support and consultations get the client's context in seconds; credit fixes no longer need a terminal.
- Positive: closes spec 0002's audit gap for guest links and deletions.
- Negative: a set of queries that read across users; they must stay in their own module and behind the guard.
- Negative: changing staff needs a redeploy.

## Follow-up

- `/sync`: note `src/db/queries/staff.ts` as the one cross user query module in `src/db/AGENTS.md`.
- Spec 0002: its "durable audit table" follow up is done by this spec.
- Later, if needed: a business totals page, chat access with a stated reason, and the Better Auth admin plugin if staff grows past a few people.

## Rationale

See [rationale.md](rationale.md).
