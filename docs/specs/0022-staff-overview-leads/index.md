# 0022. Staff overview and consulting leads

**Date**: 2026-12-18
**Status**: In Progress

## Summary

Staff get two new pages in the staff console (spec 0021).
- **Overview:** how the business is doing over the last 7 or 30 days. It shows sign ups, how many guests become accounts, how many tool runs finish and where people stop, cash in from Paystack, and what AI costs against what clients pay.
- **Leads:** clients worth a call. It shows clients who asked for a strategy call, and clients whose report shows a weak business ("Prospects"). Staff can mark each lead's progress and export the list.

Clients are told about this in an updated privacy notice and can turn contact off on their profile page.

## Requirements

**User stories**:
- As a BeamX owner, I want one page with the last month's numbers so I know whether the product is growing and paying for its AI.
- As a BeamX adviser, I want a list of clients who asked for a call or clearly need help, with their report, so I can reach out with something useful to say.
- As a client, I want to know BeamX may contact me about my report, and to be able to say no.

**Acceptance criteria**:

*Access and frame*
- **AC-1**: The staff header gains **Overview** and **Leads** links beside Clients and Audit log. `/staff/overview` and `/staff/leads` (and the export) sit behind `requireStaff` like every staff page (spec 0021 AC-1): anyone else gets the not found page. They are never cached or indexed (spec 0021 AC-10), and no client page links to them.
- **AC-2**: **Excluded accounts** never count anywhere on these pages: accounts whose email is in `STAFF_EMAILS`, or whose email domain is in the new optional `METRICS_EXCLUDE_DOMAINS` (a comma separated list, case insensitive). Their sign ups, runs, payments, credit entries and AI usage are left out of every overview number. They never appear as leads. The check lowercases the email and matches the domain after the last `@`. Payments and AI usage whose `user_id` is null (a deleted account) cannot be matched to an email, so they still count.

*Overview*
- **AC-3**: The overview has a period switch, **Last 7 days** or **Last 30 days** (default 30), held in `?period=7|30`. Any other value falls back to 30.
  - A period is that many Lagos calendar days ending today, with today counted so far.
  - Every headline number also shows the previous period of the same length ("vs previous 30 days"), except guest based figures (AC-4) and stopping questions (AC-5), which show it on the 7 day view only: guests are purged after 30 days, so an older window undercounts them.
  - Bounds are `[Lagos midnight of the first day, Lagos midnight of tomorrow)`, computed in `overview-math.ts` (Lagos is UTC+1 all year). `timestamptz` columns compare directly. `user.created_at` is `timestamp` without a time zone, stored in UTC, so it is read as `created_at AT TIME ZONE 'UTC'` before comparing. The per day table buckets with `(ts AT TIME ZONE 'Africa/Lagos')::date`.
- **AC-4**: **Growth** shows:
  - **New accounts:** non guest accounts created in the period.
  - **Guests started:** guest accounts created in the period that still exist, plus the guest links in the period.
  - **Guest to account rate:** guest links in the period divided by guests started, capped at 100% (a link can belong to a guest started earlier). "None" when there are no guests.

  A guest link is a `guest_link` audit row (spec 0021 AC-7). Linked guests are deleted, so the audit row is the durable record.
- **AC-5**: **Tools** shows one row per registered tool (Stellar, Beacon, Luna), with runs **started** in the period, runs **completed** (`completed_at` in the period), and the **completion rate** (completed among those started in the period).
  - Under each tool, the **five questions where unfinished runs stop most often**, with counts.
  - An unfinished run is one started in the period that is `abandoned`, or that is `in_progress` or `paused` with no answer and no update for 24 hours.
  - "No update for 24 hours" means the later of `tool_run.updated_at` and its newest `tool_run_answer.updated_at` is more than 24 hours ago.
  - Its stopping question is the prompt of its newest answer **the client gave** (`source` is `client` or `chat`), ordered by `created_at` then `id`, newest first, labeled "stopped after". Prefilled answers (`profile`, `run`, `file`) are ignored, since they are saved together. A run with no client answer counts as "stopped before the first question".
  - The prompt comes from that run's `tool_version` questions in the registry. If the version or question is gone, the raw question id is shown instead of failing.
- **AC-6**: **Money** shows these figures for the period, each with the previous period:
  - **Cash in:** succeeded Paystack payments by `paid_at`, in naira.
  - **Credits sold:** `purchase` ledger entries.
  - **Credits used:** `run_charge` plus `chat_charge` entries. The ledger stores charges as negative amounts, so this is `-sum(amount)`. `adjustment`, `expiry`, `guest_grant_forfeit` and grants are not usage.
  - **AI cost:** `sum(ai_usage.cost_usd)` computed in SQL (the column is `numeric` and comes back as text), converted at `billingConfig.chat.usdToNgn`.
  - **Margin:** credits used × `billingConfig.ngnPerCredit`, minus AI cost in naira.
  - Cash in keeps a deleted account's payments (the rows stay, spec 0004), but that account's ledger entries are gone, so cash in and credits sold can drift apart over time.
- **AC-7**: A **per tool money table** shows, for the period:
  - one row each for Stellar, Beacon and Luna: credits charged (`run_charge` entries whose run has that `tool_id`), their naira value, the AI cost of calls whose `run_id` belongs to that tool, and the margin;
  - one **Chat and other** row: `chat_charge` entries, plus `run_charge` entries whose run was deleted (`run_id` null), against AI calls with no `run_id` (chat, titles, extraction, and calls of deleted runs).

  A **per day table** lists each Lagos day in the period, newest first: cash in, credits used in naira, AI cost in naira, margin.
- **AC-8**: **AI spend today** shows today's AI spend in US dollars against `AI_DAILY_SPEND_CAP_USD`, as an amount and a percentage, and says "Cap reached" once the cap's tripped marker is set.
  - Today's spend is read from the spend cap's own key, `limitKeys.spend(lagosDate(now))`, through the limit store's `tryRead`. "Cap reached" shows when that spend is at or above the cap, the same test `guestSpendCap` uses (the tripped marker holds a timestamp, so it is not read).
  - If Redis throws, it shows "Unavailable", and the rest of the page still renders. With the open limit store (dev and CI, no Upstash) it shows $0.00.
- **AC-9**: A period with no data shows zeros and "None" where a rate cannot be computed. It never shows an error.
  - If the overview's database read fails, the page shows the friendly error card, never a blank page or a 500.
  - Viewing the overview writes no audit row, because it names no client.

*Leads*
- **AC-10**: `/staff/leads` has two tabs (`?tab=asked|prospects`, default `asked`).
  - **Asked for a call:** signed up accounts with at least one consultation that has `opened_at` set or `status = booked`.
  - **Prospects:** signed up accounts not in the first tab whose **latest** completed Stellar run is `red` or `yellow`, or whose **latest** completed Beacon run has any category below 50%.
  - Membership is computed on each visit in SQL, never stored: `DISTINCT ON (user_id, tool_id) ... ORDER BY completed_at DESC` for the latest run, `scores->>'level' IN ('red','yellow')` for Stellar, and a check that any of the five `scores->'categories'->*->>'percentage'` is below 50 for Beacon. Zod parsing (`scoresSchema`) is used only to render the rows on the page; a row that fails to parse shows a blank verdict but stays listed, so page sizes hold.
  - A Prospect is listed only once their newest `policy_acceptance` for `privacy` is at or after the version bumped in AC-19 (they tapped OK on the update card, or signed up after it). Clients in Asked for a call are listed regardless, because they asked.
- **AC-11**: Each lead row shows:
  - email and name, plus the business name and industry from the business profile when present, each read with `parseFact` and shown with `formatFact` (`tools/_kit/facts.ts`, so the industry shows its label). A missing or unparseable fact shows blank;
  - the report that put them on the list. For Prospects, the qualifying report with the newest `completed_at` (if both tools qualify, the newer one). For Asked for a call, the client's latest completed Stellar or Beacon run, or "No report". It shows the tool; the score out of 100 (Stellar `scores.score`, Beacon `scores.total`); the verdict (Stellar `scores.level`, or Beacon's weakest category by lowest percentage, ties broken by the fixed category order, labeled from `tools/beacon/categories.ts`, with its percentage); the completed date; and a link to that report in the staff console;
  - for the first tab, the call: "Opened booking" with `opened_at`, or "Booked" with `start_time`;
  - lead status (New when there is no row), note, who updated it and when;
  - a link to the staff client page.
- **AC-12**: **Filters:** tool (Any, Stellar, Beacon), lead status (Any, or one of the five), and period (7, 30 or 90 days, or All) by the lead's date. The lead's date is the newest call intent for the first tab (the greatest `opened_at` or `booked_at` across the client's consultations), and the report's `completed_at` for Prospects.
  - Order is newest date first, 50 rows a page, by a keyset cursor on (lead date, user id).
  - Filters are held in the URL, so a filtered view can be shared between staff.
- **AC-13**: A client who has opted out of contact (a `contact_preference` row), a guest, or an excluded account (AC-2) never appears in either tab or in an export.
- **AC-14**: Staff can set a lead's status and note: **New**, **Contacted**, **Call booked**, **Won** or **Not interested**, and a note of at most 500 characters.
  - The note is trimmed, and an empty note is stored as null. The database enum holds the four statuses; no row means New. Setting New with no note deletes the row.
  - The change saves through a Server Action that checks `requireStaff`. It writes the row and a `staff_lead_update` audit row (status only, never the note text) in one SQL statement: an upsert with `ON CONFLICT (user_id) DO UPDATE ... WHERE status IS DISTINCT FROM excluded.status OR note IS DISTINCT FROM excluded.note RETURNING`, feeding the audit insert. A delete is audited as status `new` the same way.
  - Saving the same status and note again changes nothing and writes no new audit row.
- **AC-15**: **Export CSV** downloads exactly the rows the current tab and filters match, up to 1,000, as `BeamX-leads-YYYY-MM-DD.csv` (Lagos date).
  - Columns: email, name, business name, industry, tool, score, verdict, report date, call status, call time, lead status, note.
  - A cell starting with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading `'`, so spreadsheets never run it as a formula. Every cell is quoted, with inner quotes doubled, so commas and line breaks are safe.
  - The response has `Content-Disposition: attachment` and `Cache-Control: no-store`.
  - Each export writes one `staff_export_leads` audit row with the tab, the filters and the row count, in the same batch as the read and before any bytes are sent. If that write fails, nothing is sent.
- **AC-16**: Each render of `/staff/leads` writes one `staff_view_leads` audit row in the same `db.batch` as its reads, as spec 0021 AC-6 does for client pages. If that write fails, the page does not show.

*Client side*
- **AC-17**: When a client opens the strategy call booking dialog, the app posts to `/api/consultations/[id]/opened`.
  - The server sets `opened_at` only if it is still null (the first open counts), whatever the consultation's status, and only for the consultation's owner (guests included, through their session). Anyone else gets 404; no session gets 401.
  - The call never blocks or delays the dialog, and a failure is silent to the client.
- **AC-18**: The profile page gains a **Contact** section with one switch, "BeamX may email me about my reports and a free strategy call", on by default.
  - Turning it off writes a `contact_preference` row (`opted_out_at` now). Turning it on deletes the row. Either way it saves at once.
  - Guests do not see the section.
- **AC-19**: The privacy notice adds the contact purpose in plain words: BeamX staff may email you about your reports and a free strategy call, and you can turn this off on your profile page.
  - `privacyVersion` and `privacyUpdated` are bumped.
  - The existing update card (spec 0017 AC-6, `policiesOutdated` in `src/auth/terms-card.ts`) already checks both policies, so it shows once to every account after the bump, and its OK records both current versions. Its wording changes to mention the privacy update and the new contact purpose, not only the terms.
- **AC-20**: **Download my data** (spec 0017) includes `contact: "allowed" | "opted_out"` always, and the lead status and note when a row exists. Deleting an account deletes both rows (cascade).

## Decision

**Chosen option**: Option 2: Live aggregate pages on the existing staff console, with lead membership computed on read and only staff decisions stored.

Overview and leads are two new staff pages that compute every number from existing tables on each visit. Three small additions back them:
- a `consultation.opened_at` column, to record call intent;
- a `lead_status` table, for staff progress;
- a `contact_preference` table, for opt out.

There's no new library and no new service.

**Implementation skills**: `neon-drizzle` (`neondatabase/ai-rules`, `.claude/skills/neon-drizzle/`) · `shadcn` (`shadcn-ui/ui`, `.claude/skills/shadcn/`) · `next-cache-components-adoption` (`vercel/next.js`, `.claude/skills/next-cache-components-adoption/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

| Entity | Fields | Keys and constraints |
|---|---|---|
| `consultation` (existing) | **new** `opened_at timestamptz` nullable | Set once, by the owner, only while null |
| `lead_status` (new) | `user_id uuid` · `status lead_status_kind not null` (`contacted`, `call_booked`, `won`, `not_interested`) · `note text` nullable, at most 500 characters (check constraint) · `updated_by uuid` nullable · `updated_at timestamptz not null default now()` | PK `user_id` → `user.id` on delete cascade (1:1). `updated_by` → `user.id` on delete set null. No row means New |
| `contact_preference` (new) | `user_id uuid` · `opted_out_at timestamptz not null default now()` | PK `user_id` → `user.id` on delete cascade (1:1). No row means contact allowed |
| `audit_action` enum (existing) | **new values** `staff_view_leads`, `staff_export_leads`, `staff_lead_update` | `details` holds `{tab, count}` for exports and `{status}` for updates, never note text |

Both new tables go on `LINK_EXCLUDED_TABLES` (in `src/db/queries/users.ts`) with the reason "guests never have rows": the contact switch and `setLeadStatus` refuse guests. A move statement would collide on the primary key, so none is written. `consultation` is already on `LINKED_TABLES`, so `opened_at` follows a guest who signs up.

**State transitions** (lead status, staff driven, any to any):
`New (no row)` ⇄ `contacted` ⇄ `call_booked` ⇄ `won` | `not_interested`. Setting New with an empty note deletes the row. There's no automatic transition: a booking webhook does not change the lead status.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/staff/overview` | GET page | `period`: `7`, `30` (opt) | Growth, Tools, Money, per tool and per day tables, AI spend today | staff (`requireStaff`) | not found for non staff; error card on DB failure |
| `/staff/leads` | GET page | `tab`: `asked`, `prospects` · `tool` · `status` · `days`: `7`, `30`, `90`, `all` · `cursor` (all opt) | 50 lead rows, next cursor | staff | not found; invalid cursor shows page 1 |
| `/staff/leads/export` | GET route | the same filters as the page | `text/csv` attachment, at most 1,000 rows | staff | 404 for non staff |
| `setLeadStatus` | Server Action | `clientId: uuid`, `status: new or one of four`, `note: string ≤ 500` | `{ok, status, note, updatedBy, updatedAt}` | staff | `not_found` (client gone or a guest), `invalid` (note too long) |
| `/api/consultations/[id]/opened` | POST | path `id` | 204 | signed in owner (guest owners included) | 404 not owner or unknown; 401 no session |
| `setContactPreference` | Server Action (profile) | `allowed: boolean` | `{ok, allowed}` | signed in, non guest | `guest` refused |

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Overview | Period bounds | `period` param; Lagos midnights computed in `overview-math.ts` (UTC+1); `user.created_at` read `AT TIME ZONE 'UTC'`; previous period is the same length just before |
| Overview | Excluded account set | `env.STAFF_EMAILS` plus `env.METRICS_EXCLUDE_DOMAINS` matched on `user.email` |
| Overview | New accounts | `user` where `is_anonymous` is false and `created_at` is in the period |
| Overview | Guests started, guest links | `user` where `is_anonymous` is true and `created_at` is in the period, plus `audit_event` rows with `action = guest_link` and `at` in the period |
| Overview | Started, completed, completion rate | `tool_run.created_at`, `tool_run.completed_at`, `tool_run.status` by `tool_id` |
| Overview | Stopping question | newest `tool_run_answer` with `source` in (`client`, `chat`) per unfinished run, by `created_at`, `id` → its question id → the prompt from that run's `tool_version` in `tools/registry.ts`, else the raw id; "24 hours" uses the later of `tool_run.updated_at` and the newest `tool_run_answer.updated_at` |
| Overview | Cash in | `payment.amount_kobo / 100` where `status = succeeded` and `paid_at` is in the period |
| Overview | Credits sold, used, per tool charged | `credit_ledger.amount` by `kind` (charges are negative, so used = `-sum`); per tool through `credit_ledger.run_id → tool_run.tool_id`; a `run_charge` whose run was deleted (null `run_id`) counts under Chat and other |
| Overview | AI cost in naira | `sum(ai_usage.cost_usd)` in SQL × `billingConfig.chat.usdToNgn` (1,700); per tool through `ai_usage.run_id → tool_run.tool_id`; no `run_id` means Chat and other |
| Overview | Margin | credits used × `billingConfig.ngnPerCredit` (100) minus AI cost in naira |
| Overview | AI spend today, cap reached | Upstash `limitKeys.spend(lagosDate(now))` through the limit store's `tryRead`; cap reached when spend ≥ `env.AI_DAILY_SPEND_CAP_USD` |
| Leads | Asked membership, call fields, lead date | `consultation.opened_at`, `status`, `start_time`, `booked_at`; lead date = greatest `opened_at` or `booked_at` across the client's consultations |
| Leads | Prospect membership | SQL: latest completed `tool_run` per user per tool (`DISTINCT ON`); Stellar `scores->>'level'`; Beacon any category `percentage < 50`; newest `policy_acceptance` for `privacy` at or after the AC-19 version |
| Leads | Shown report, score, verdict | Prospects: newest qualifying run; Asked: latest completed Stellar or Beacon run, else "No report"; Stellar `scores.score` and `level`; Beacon `scores.total` and the lowest category (ties by fixed category order, label from `tools/beacon/categories.ts`), parsed with each tool's `scoresSchema` for display |
| Leads | Business name, industry | `business_profile.facts` keys `business_name` and `industry`, through `parseFact` and `formatFact` in `tools/_kit/facts.ts`; blank when missing |
| Leads | Lead status, note, updated by | `lead_status` row; `updated_by` shown as that staff member's `user.email`, or "Former staff" when null |
| Leads | Opted out | existence of a `contact_preference` row |
| Export | File date | `lagosDate(now)` |
| Download my data | Contact state | `contact: "allowed"` when no `contact_preference` row, else `"opted_out"` |
| Contact switch | Current state | existence of the caller's `contact_preference` row |
| Policy card | Show or not | newest `policy_acceptance` per policy vs `currentVersion("terms")` and `currentVersion("privacy")` |

**Key invariants**:
- Overview and leads read only. They never write client data, except `lead_status` through AC-14.
- No opted out, guest or excluded account appears in a lead row or an export, whatever the filters.
- `opened_at` is written at most once per consultation and never cleared.
- Audit rows for leads hold ids, counts, statuses and filters, never note text, report content or emails.
- A Prospect who has not accepted the new privacy version is never listed or exported.
- Every money figure uses the billing config's `ngnPerCredit` and `usdToNgn`, never a hardcoded rate.
- All reads for one page go in one `db.batch` (Frankfurt is far from Nigeria, AGENTS.md).

**Security model**:
- Every staff page, the export route and `setLeadStatus` call `requireStaff` first. That is a fresh database read of the session user against `STAFF_EMAILS` (spec 0021).
- All staff see all numbers (no roles yet).
- The opened route checks the consultation's `user_id` against the session.
- The contact switch acts only on the caller's own row.
- **Compliance scope:** Nigeria Data Protection Act. Contacting Prospects is direct marketing. It relies on the notice (AC-19), an opt out honoured everywhere (AC-13), the client's right of access (AC-20), and erasure on account deletion (AC-20).
- The CSV leaves the app holding personal data. It is capped, audited before it is sent, and guarded against formula injection.
- Staff email clients from their own mail accounts; the lead list stores no email content. Every such email ends with a line saying how to turn contact off (the profile switch).

**Configuration required**:
- `METRICS_EXCLUDE_DOMAINS`: optional, comma separated email domains (for example `test.beamx,beamxsolutions.com`) whose accounts are left out of the overview and leads. Read through `src/lib/env.ts` and listed in `.env.example`.

**Critical test scenarios**:
- Happy path: a client finishes a Stellar run scored yellow, then opens the booking dialog. They appear under Asked for a call (not Prospects) with "Opened booking". Staff set Contacted with a note and export the CSV. The audit log shows the view, the update and the export. Verifies **AC-10**, **AC-11**, **AC-14**, **AC-15**, **AC-16**, **AC-17**.
- Opt out: the same client turns the switch off on their profile, and disappears from both tabs and from the next export. Verifies **AC-13**, **AC-18**.
- Overview math: fixture rows (two payments, one failed; three runs, one abandoned after question 3; AI usage with and without a run; one excluded staff account) give exact cash, credits, margin, completion rate and stopping question. Verifies **AC-2**, **AC-5**, **AC-6**, **AC-7**.
- Failure: Redis down shows "Unavailable" for AI spend and the rest of the overview renders. An empty dev database shows zeros and "None". Verifies **AC-8**, **AC-9**.
- Auth: a signed in non staff account gets the not found page for both pages and a 404 from the export. Another client's consultation id on the opened route gets 404. Verifies **AC-1**, **AC-17**.
- Policy card: an account that accepted the old privacy version sees the card once; OK records both versions. Verifies **AC-19**.

## Build plan

Tracer Bullet, leads first: it needs the migration and touches every layer (client, data, staff UI, export). The overview is read only on top.

1. Migration: `consultation.opened_at`, the `lead_status_kind` enum and `lead_status` table, the `contact_preference` table, and three `audit_action` values. Add both tables to `LINK_EXCLUDED_TABLES` and to the account export. Satisfies **AC-10**, **AC-14**, **AC-20**.
2. `METRICS_EXCLUDE_DOMAINS` in `env.ts` and `.env.example`, plus a pure `isExcluded(email, staffEmails, domains)` helper with a Vitest. Satisfies **AC-2**.
3. The opened route, `POST /api/consultations/[id]/opened`, and the consultation dialog calling it on open (fire and forget). Satisfies **AC-17**.
4. `src/db/queries/leads.ts`: membership and rows for both tabs with filters and cursor, opted out, guest and excluded accounts left out, one batch with the `staff_view_leads` audit insert. Pure verdict helpers (Stellar level, Beacon weakest category) with Vitests. Satisfies **AC-10**, **AC-11**, **AC-12**, **AC-13**, **AC-16**.
5. The `/staff/leads` page: tabs, filters, table, empty states, and Overview and Leads links in the staff header. Satisfies **AC-1**, **AC-11**, **AC-12**.
6. `setLeadStatus` Server Action and the inline status and note editor, writing the row and audit in one statement, no write when nothing changed. Satisfies **AC-14**.
7. `/staff/leads/export`: a pure CSV builder (escaping and formula guard, with Vitests), the 1,000 row cap, the audit row. Satisfies **AC-13**, **AC-15**.
8. The contact switch on the profile page and `setContactPreference`. Satisfies **AC-18**.
9. Privacy notice text, `privacyVersion` and date bump, and the update card's wording (it already checks both policies). Satisfies **AC-19**, **AC-10**.
10. `src/db/queries/overview.ts`: one batch of aggregate queries for both periods, plus pure `overview-math.ts` (rates, margin, naira conversion, period bounds, stopping question) with fixture Vitests. Satisfies **AC-3** to **AC-7**, **AC-9**.
11. AI spend today, read from the spend cap's keys with `tryRead`. Satisfies **AC-8**.
12. The `/staff/overview` page: period switch, stat cards with "vs previous", tool table with stopping questions, money tables, AI spend, error card. Plus a `/design` showcase and a DB integration test covering the leads and overview queries. Satisfies **AC-1**, **AC-3** to **AC-9**.

## Consequences

**Positive**:
- Owners see growth, completion and margin without opening the database. Advisers get a ready call list grounded in each client's own report.
- No new service, library or scheduled job. Every number traces to a table that already exists.
- Contact is consented and reversible, which keeps BeamX on the right side of data protection law.

**Negative / tradeoffs**:
- History is capped at 30 days for the overview (the guest purge window). Longer trends need the daily totals table this spec defers.
- "Credits used" includes free starter and sign up credits, so margin overstates cash margin. Cash in is shown separately for that reason.
- Every visit runs the aggregates. That's fine at today's volume, but it will need indexes or stored daily totals as data grows.
- "Opened booking" is intent, not a booking. On the Calendly free plan, Booked stays rare.
- The privacy bump shows the update card to every account once, and Prospects stay hidden until they tap OK, so the Prospects list starts nearly empty and fills as clients return.
- Cash in and credits sold can drift apart after accounts are deleted, and a deleted test account's payments and AI cost can no longer be excluded.

**Neutral**:
- New audit actions appear in `/staff/audit` with their own labels.
- Staff notes become part of what a client can download about themselves, so they should be written accordingly.

## Follow-up

- [ ] A daily totals table, written by the daily job, for 90 day and all time history (deferred here).
- [ ] Staff roles (Admin and Support) and in-app staff management, including whether Support sees money numbers (Better Auth admin plugin, noted in spec 0021).
- [ ] The problems queue and support actions (retry a report, resend email, refunds) from the same staff review.
- [ ] If the Calendly plan is upgraded and webhooks run, consider moving a lead to Call booked automatically.
