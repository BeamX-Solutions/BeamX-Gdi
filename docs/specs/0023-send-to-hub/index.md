# 0023. Send a won lead to Hub

**Date**: 2026-12-19
**Status**: In Progress

## Summary

When a lead in Lens (the staff leads list, spec 0022) becomes a paying client, staff press **Send to Hub** and the client appears in Hub, BeamX's client portal. Hub gets the business name, the contact, and an internal note with the latest report score and a link back to Lens. The two apps talk through one signed request from server to server (a shared secret proves it came from Lens), never a shared database. It is the first link of a Lens and Hub ecosystem: one time, one way, no emails to the client.

## Requirements

**User stories**:
- As a BeamX adviser, when a lead signs, I want one button that puts them into Hub so I don't type their details again.
- As the BeamX team in Hub, I want to see that a new client came from Lens, with their report score, so I start the work knowing their weak spots.
- As a client, I want my details to move only when I have agreed to work with BeamX.

**Acceptance criteria**:

*The button*
- **AC-1**: On the leads list (both tabs) and on the staff client page, a client whose lead status is **Won** and who has no `hub_link` row shows a **Send to Hub** button. Any other status shows no button. When `HUB_URL` or `HUB_LENS_SECRET` is not set, the button shows disabled with the hint "Hub is not connected".
- **AC-2**: A client who turned contact off (`contact_preference`, spec 0022) shows no button. The client page says "This client turned contact off, so Lens won't send them to Hub", and the server action refuses them (`contact_opted_out`).
- **AC-3**: The button opens a dialog that shows exactly what will be sent: the client name, the contact name, the email and the report summary line. It also has an unticked checkbox, "The client agreed to become a BeamX client". **Send** stays off until the box is ticked, and the server action refuses any call without `confirmed: true`.

*What is sent*
- **AC-4**: The client **name** is the first non-empty value, after trimming, of: the profile's `business_name` fact, then the account's `name`, then the email. An empty string counts as missing. It is cut to 200 characters. The **contact name** is the account's `name` trimmed, or null when it is empty. The **contact email** is the account's email, trimmed and lowercased.
- **AC-5**: The **notes** text reads `From BeamX Lens, sent by <staff email> on <YYYY-MM-DD>.` (the day from `lagosDate(now)`). Then comes one line per tool with a completed report, newest report per tool: `<toolLabel(toolId)> <score>/100, <verdict> (<lagosDate(completedAt)>)`, with score and verdict from the same `scoreLine` helper `leadView` uses. A report whose scores fail to parse is skipped, never a reason to refuse the send. Last comes `Lens client page: <NEXT_PUBLIC_APP_URL without a trailing slash>/staff/clients/<id>`. With no usable report, the middle line reads `No report yet`. The whole text is cut to 4,000 characters. Notes never hold answers, advice or credits.

*The signed connection*
- **AC-6**: Lens sends `POST <HUB_URL>/api/lens/clients` with a JSON body and two headers. `X-Lens-Timestamp` is unix seconds. `X-Lens-Signature` is `v1=<hex HMAC SHA-256 of "<timestamp>.<raw body>" keyed with the shared secret>`. Lens builds the body string once with `JSON.stringify`, signs that exact string and sends that same string. Hub reads the raw text (`await req.text()`), refuses it with **413** when it is over 16 KB (measured on the text, never trusting `Content-Length`), and verifies the signature before it parses any JSON. The check refuses, without throwing: a missing header, a header without the `v1=` prefix, non hex input, a hash of the wrong length (checked before `timingSafeEqual`), and a timestamp that is not a plain integer. Any of these, a wrong hash, or a timestamp more than 300 seconds old or more than 60 seconds ahead gets **401** with `{error: "bad_signature"}` and no detail. A body that then fails Hub's Zod schema gets **422**. Hub allows at most 30 requests a minute to this endpoint with its existing rate limiter, answering **429** beyond that.

*What Hub does*
- **AC-7**: When no client matches (AC-8), Hub runs `insert into clients (name, contact_name, contact_email, notes, status, lens_user_id) values (…, 'active', …) on conflict (lens_user_id) where lens_user_id is not null do nothing returning id`. When that returns a row, Hub inserts in the same `sql.begin` transaction one internal `activity` row (`kind` `lens_import`, `client_visible` false, `actor_id` null, summary `Added from Lens by <staff email>`) and answers **201** `{clientId, outcome: "created"}`. When it returns nothing (a racing send won), Hub selects by `lens_user_id`, writes no activity row and answers **200** `linked`. Hub never catches a unique violation inside the transaction. No email is sent, and no user or invite is created.
- **AC-8**: Hub matches an existing client in this order, taking the lowest `id` when several match a step. First, `clients.lens_user_id` equals the sent id. Second, `lower(clients.contact_email) = lower($email)`. Third, `users.kind = 'client'` and `lower(users.email) = lower($email)`, which matches `users.client_id`. The first step that matches wins. On a match, Hub answers **200** `{clientId, outcome: "linked"}` and changes nothing visible. It sets `lens_user_id` only when it is null (`update … where id = $1 and lens_user_id is null`), never overwrites a different one, and writes no activity row.

*What Lens records*
- **AC-9**: On a 200 or 201, Lens writes the `hub_link` row and a `staff_send_to_hub` audit row (`{hubClientId, outcome}`) in one statement. The audit row is written only when the link row was actually inserted (`ON CONFLICT DO NOTHING`), so a double press audits once. The lead then shows a pill, **In Hub** (created) or **Linked in Hub** (linked), linking to `<HUB_URL>/team/clients/<hubClientId>` in a new tab, and the button is gone. Changing the lead status later never removes the link.
- **AC-10**: Lens maps every failure to an error code and a line in the dialog:
  - no answer within 10 seconds, a network error, a 500, a 429, or a reply that fails Lens's Zod schema → `hub_unreachable`, "Hub didn't answer. Nothing was saved. Try again.";
  - 401 → `hub_keys`, "Lens and Hub keys or clocks don't match. Ask whoever set up Hub.";
  - 503 → `hub_not_ready`, "Hub isn't set up to receive clients yet.";
  - 413 or 422 → `hub_rejected`, "Hub refused this client's details. Check the email and try again later.".

  In every case Lens writes nothing and never retries on its own. It logs `hub_send_failed` with the status and error code only (no email, names, URL or headers). A retry is safe because Hub matches by `lens_user_id` (AC-8). A retry after Hub actually created the client comes back as `linked`.

*Access, privacy and data*
- **AC-11**: `sendToHubAction` starts with the staff check (spec 0021). A non staff caller gets the refused result, with no Hub call and no write. The Hub endpoint has no session: only the signature lets a request in. It writes only `clients` and `activity`.
- **AC-12**: The privacy notice gains one sentence under the contact purpose: "If you become a BeamX client, BeamX staff may move your name, email, business name and report scores to Hub, BeamX's client portal, to manage the work with you." `LEGAL.privacyVersion` stays the same (the user's call: a small addition, not a change of terms), and `src/legal/AGENTS.md` records that this sentence was added without a bump.
- **AC-13**: Download my data includes `hubLink: {hubClientId, outcome, sentAt}` when the row exists (or null), added to `export-shape.ts`. `hub_link` is on `LINK_EXCLUDED_TABLES` with the reason "only accounts with a Won lead have rows" (guests never do), and `link.int.test.ts` picks the entry up. Deleting the Lens account deletes its `hub_link` row (FK cascade), and deleting a staff member sets `sent_by_user_id` to null. The Hub client stays, because it is BeamX's business record in Hub.

## Decision

**Chosen option**: Option 2: a signed server to server request, one time and one way.

Lens calls one new Hub endpoint with an HMAC signed body (a keyed hash over the timestamp and body that only a holder of the shared secret can make). Hub creates or matches the client and answers with its id, and Lens records the link and audits it. No shared database, no queue, no sync.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

*Lens (Neon, Drizzle; additive migration, spec 0002 AC-12)*

| `hub_link` | Type | Rules |
|---|---|---|
| `user_id` | uuid, primary key | FK `user.id` ON DELETE CASCADE |
| `hub_client_id` | integer, not null | Hub `clients.id`, `CHECK (hub_client_id > 0)` |
| `outcome` | enum `hub_link_outcome` (`created`, `linked`) | not null |
| `sent_by_user_id` | uuid, nullable | FK `user.id` ON DELETE SET NULL |
| `sent_at` | timestamptz, not null | default `now()` |

- `audit_action` enum gains `staff_send_to_hub`. Its detail schema in `queries/audit.ts` is `{hubClientId: number, outcome: "created" | "linked"}`.

*Hub (Supabase Postgres, `db/schema.sql`, safe to run again)*
- `alter table clients add column if not exists lens_user_id text;`
- `create unique index if not exists clients_lens_user on clients (lens_user_id) where lens_user_id is not null;`
- An `activity` row of `kind` `lens_import`. This is a new kind value; the column is free text, so no schema change.

**State transitions**: a Lens client goes from *not in Hub* to *in Hub* (`hub_link` exists), with outcome `created` or `linked`. It never goes back from Lens. Removing the link is out of scope.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| Lens `sendToHubAction` (Server Action, `src/app/staff/actions.ts`) | POST (action) | `clientId`: uuid (req), `confirmed`: `true` (req) | `{ok: true, hubClientId, outcome, hubUrl}` or `{ok: false, error}` | staff (`requireStaff`) | `not_won`, `already_sent`, `contact_opted_out`, `not_confirmed`, `hub_not_configured`, `hub_unreachable`, `hub_keys`, `hub_not_ready`, `hub_rejected`, `not_found` |
| Hub `/api/lens/clients` (`app/api/lens/clients/route.ts`) | POST | headers `X-Lens-Timestamp`, `X-Lens-Signature`; body `{lensUserId: string (req, 1 to 64), name: string (req, 1 to 200), contactName: string or null, contactEmail: email (req), notes: string (req, at most 4,000), sentBy: email (req)}` | 201 or 200 `{clientId: number, outcome: "created" or "linked"}` | HMAC signature only (no session; `/api/` is outside Hub's middleware matcher) | 401 `bad_signature`, 413, 422 `invalid`, 429, 503 `not_configured` when `LENS_SHARED_SECRET` is unset or the `lens_user_id` column is missing, 500 (recorded with `recordErrorSafely`) |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Show button | lead status Won | `lead_status.status` (spec 0022) |
| Show button | already sent | `hub_link` row for `user_id` |
| Show button | contact off | `contact_preference` row (spec 0022) |
| Show button | Hub configured | `env.HUB_URL` and `env.HUB_LENS_SECRET` both set |
| Payload | `lensUserId` | `user.id` of the client (the `clientId` input) |
| Payload | `name` | `LeadRow.businessName` (already `formatFact` of the `business_name` fact, "" when missing), else `user.name` trimmed, else `user.email` (AC-4) |
| Payload | `contactName`, `contactEmail` | `user.name` trimmed (null when empty), `user.email` trimmed and lowercased |
| Payload | report lines | new query `latestReportsByTool(userId)` in `queries/hub.ts` (newest completed report per tool); tool name from `toolLabel`; score and verdict from a `scoreLine(report)` helper pulled out of `leadView` so both share it; date from `lagosDate(completedAt)` |
| Dialog preview | name, contact, email, report lines | the same pure `hubPayload(...)` the send uses, computed on the server and passed to the dialog as `hubPreview` |
| Leads list row | name, email, `hub_link` | added to the leads query in `queries/leads.ts` with a left join on `hub_link` (one query, no extra query per row) |
| Payload | Lagos day, Lens link | `lagosDate(now)`; `env.NEXT_PUBLIC_APP_URL` with any trailing slash removed, plus `/staff/clients/<id>` |
| Payload, audit, link | `sentBy`, actor id, `sent_by_user_id` | the session staff member from `currentStaff()` (its email and user id) |
| Signature | timestamp, HMAC | `Math.floor(Date.now() / 1000)`; `env.HUB_LENS_SECRET` |
| Hub match and insert | client id, outcome | `clients` (`lens_user_id`, `contact_email`) and `users.email` (AC-8) |
| Pill | label and link | `hub_link.outcome`, `hub_link.hub_client_id`, `env.HUB_URL` with any trailing slash removed |
| Hub activity | `actor_id` | null (a Lens email is not a Hub user) |
| Export | `hubLink` | `hub_link` row |

**Key invariants**:
- One Lens client has at most one `hub_link` (primary key). One Hub client has at most one `lens_user_id` (partial unique index).
- Lens writes `hub_link` only after Hub returned a valid 200 or 201, and writes the audit row in the same statement only when the link row was inserted.
- Hub never sends an email, creates a user, or changes an existing client's visible fields because of a Lens request.
- Lens signs the exact string it sends, built once. Hub verifies over the raw text before it parses any JSON.
- The shared secret lives only in env vars (`HUB_LENS_SECRET` in Lens, `LENS_SHARED_SECRET` in Hub, the same value) and is never logged, stored or sent in a body.
- Notes hold only the summary in AC-5: no answers, advice text, credits or payments.

**Security model**:
- Lens: only staff (spec 0021 `requireStaff`) can send. Every send that writes is audited with the staff id. Guests can never be sent (Won is only set on accounts, AC-13).
- Hub: the endpoint trusts nothing but the signature. It answers with ids only, never other clients' data. A matching email reveals only that client's id to a holder of the secret (Lens staff, who are BeamX staff in Hub too).
- Personal data crossing over is a name, email, business name and scores, covered by the privacy notice line (AC-12) and the staff confirmation (AC-3). Both apps hold it in BeamX controlled databases (Neon in Frankfurt; Hub's Supabase project).
- Replay: the signature covers the timestamp, and requests outside the window are refused. Inside it, a replay can only repeat the same idempotent create (AC-8).

**Configuration required**:
- `HUB_URL` (Lens, optional, Zod `z.url()`, e.g. `https://hub.beamxsolutions.com`): Hub's address. Code strips a trailing slash.
- `HUB_LENS_SECRET` (Lens, optional, Zod `z.string().min(32)`): the shared signing secret. The button is disabled when either Lens var is missing.
- `LENS_SHARED_SECRET` (Hub, optional, at least 32 characters, the same value): the endpoint answers 503 when it is unset.
- Both apps list the new vars in their `.env.example`. Lens reads them through `src/lib/env.ts`.

**Critical test scenarios**:
- Happy path: a Won client with a Beacon report is sent. Hub returns 201 and creates the client, its notes and one `lens_import` activity row. Lens writes `hub_link` (created) and one audit row, and the lead shows **In Hub**. Verifies **AC-1**, **AC-4**, **AC-5**, **AC-7**, **AC-9**.
- Duplicate: the email already belongs to a Hub client user. Hub returns 200 `linked`, changes nothing else, and Lens shows **Linked in Hub**. A second press finds `already_sent`. Verifies **AC-8**, **AC-9**.
- Signature: a wrong secret, an old timestamp and a changed body each get 401 from Hub and create nothing. Lens shows the keys message and writes nothing. Verifies **AC-6**, **AC-10**.
- Timeout: Hub stalls past 10 seconds. Lens shows the try again message and writes nothing. The retry comes back `linked` with the same client id. Verifies **AC-10**.
- Refusals: status Contacted, contact turned off, unticked box, missing env, and a non staff caller are each refused with their error and make no Hub call. Verifies **AC-1**, **AC-2**, **AC-3**, **AC-11**.
- Data: Download my data shows `hubLink`. Deleting the account removes `hub_link` and keeps the Hub client. The privacy notice shows the sentence with the same version. Verifies **AC-12**, **AC-13**.

## Build plan

Tracer Bullet: one thin send working end to end through both apps first, then the dialog, refusals and data rules around it.

1. **Hub endpoint** (Hub repo):
   - add the `lens_user_id` column and partial unique index to `db/schema.sql`;
   - add `lib/lens.ts` with `verifyLensSignature(rawBody, headers, secret, now)`, pure and in constant time, plus `importLensClient(input)` (match order, one transaction, the activity row);
   - add `app/api/lens/clients/route.ts` (size limit on the raw text, signature before parse, Zod schema, rate limit, status codes, 503 when the secret or the new column is missing);
   - add the `LENS_SHARED_SECRET` var;
   - add `tests/e2e/lens-import.spec.ts`, posting signed and unsigned bodies.

   The user applies the schema to Hub production with `npm run db:setup` before pushing. Satisfies **AC-6**, **AC-7**, **AC-8**, **AC-11**.
2. **Lens migration and env**: the `hub_link` table and `hub_link_outcome` enum, the `staff_send_to_hub` audit action and its detail schema, `HUB_URL` and `HUB_LENS_SECRET` in `env.ts` and `.env.example`, and the `LINK_EXCLUDED_TABLES` entry. Satisfies **AC-9**, **AC-13**.
3. **Lens send path**:
   - `src/lib/hub.ts`, with a pure `signHubRequest(body, secret, now)` and `hubPayload(...)` built from the name fallback and notes lines, plus a `sendToHub` fetch with a 10 second `AbortSignal.timeout` and a Zod checked reply;
   - `src/db/queries/hub.ts`, with `linkOf(userId)`, `latestReportsByTool(userId)` and `recordLink(...)`: insert `ON CONFLICT DO NOTHING RETURNING`, audit in the same statement through a writable CTE that selects from the returned row;
   - pull `scoreLine(report)` out of `leadView` so the leads list and the notes share it; add the name, email and `hub_link` left join to the leads query;
   - `sendToHubAction` with every refusal.

   Satisfies **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-9**, **AC-10**, **AC-11**.
4. **Lens UI**: a `SendToHubDialog` component (the server computed `hubPreview`, checkbox, error lines), the button and pill on the leads list row and on the client page, the disabled "Hub is not connected" state, and the contact off line. Showcase it on `/design`. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-9**, **AC-10**.
5. **Privacy and export**: the notice sentence in `src/legal/content.ts` (no version bump); `hubLink` in `export.readAll` and `export-shape.ts`. Satisfies **AC-12**, **AC-13**.
6. **Tests**:
   - Lens unit tests for signing (a body changed by one space fails), the payload (fallbacks, length cuts, skipped bad reports) and the action's refusals and error mapping (fetch mocked);
   - a Lens integration test for `recordLink` (a double insert audits once) and the export;
   - Hub e2e tests from task 1.

   Then set both secrets in Vercel, in both projects. Satisfies every AC through its scenario above.

## Consequences

- **Good:** a won lead moves into Hub in one click with its report context, and every send is audited on the Lens side and recorded on the Hub side.
- **Good:** the apps stay independent. Either can be down, redeployed or changed without breaking the other's data, and the endpoint is the only contract between them.
- **Cost:** two repos change together, and the Hub schema must be applied to production by hand before its push (Hub's rule).
- **Cost:** one more secret to rotate, in both Vercel projects at once. Rotating it means a short window where sends fail with the keys message.
- **Limit:** one way and one time. A newer report, a rename in Hub, or a deleted Hub client is not reflected in Lens. The pill can point at a Hub client that was since deleted (Hub shows its not found page).
- **Limit:** a retry after a timeout reports `linked` even when this very send created the client. The client is still right; only the label differs.
- **Risk:** two Lens accounts with the same email both link to one Hub client, since Hub never overwrites a set `lens_user_id`. Staff see it from the pill and fix it in Hub.
- **Risk:** matching by email links to the wrong client if two businesses share one email address. Staff see the Hub link right away and can fix it in Hub.

## Follow-up

- [ ] Later steps of the ecosystem, each its own spec: booked strategy calls as Hub tasks, Lens reports on the Hub client page, and one staff sign in through Hub.
- [ ] Removing or redoing a link from Lens (an admin "Unlink" with an audit row), if staff ask for it.
- [ ] Hub `AGENTS.md`/`CLAUDE.md` gains a line about the Lens endpoint and its secret, through Hub's own docs (outside this repo).
