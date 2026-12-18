# 0022. Staff overview and consulting leads: rationale

## Context

The staff console (spec 0021) answers one question: what happened to this one client. It can't say how the business is doing, who to call, or whether the product pays for its AI. Those answers matter more as BeamX heads toward its commercial launch, and the data behind them is already stored:
- payments;
- the credit ledger;
- runs and their scores;
- per call AI cost (`ai_usage`);
- guest links in the audit log.

BeamX's real revenue is consulting, and the app already offers a free strategy call after a report. It doesn't record that a client opened the booking dialog, though. On the Calendly free plan the booking webhook never runs (spec 0016), so call intent is invisible today.

Contacting clients who never asked is direct marketing under the Nigeria Data Protection Act. That needs notice and an easy opt out, and the current privacy notice doesn't mention it.

Forces at play:
- **Retention:** guests are purged 30 days after their last activity, and linked guests are deleted at once, which limits how far back guest counts stay exact.
- **Latency:** the database is in Frankfurt and clients are in Nigeria, so reads must be few and batched.
- **Team size:** small, so no new service or library is welcome.
- **Process:** the staff console has no roles yet.

## Options considered

### Option 1: Export data to a spreadsheet or BI tool

Staff run a script or connect a BI tool to a read replica, and build charts there.
- **Pros:** flexible charts, no app code.
- **Cons:** client data leaves the app unaudited, someone must maintain the tool, there's no opt out enforcement, and non engineers can't self serve.

### Option 2: Live aggregate pages in the staff console (chosen)

Two staff pages compute everything from existing tables on each visit. Only three things are added: call intent (`opened_at`), staff progress (`lead_status`) and opt out (`contact_preference`).
- **Pros:** reuses the staff guard and audit, no new infrastructure, the numbers are always current, and opt out is enforced in one query layer.
- **Cons:** history is limited to 30 days, and the aggregates run on every visit.

### Option 3: Stored daily totals plus a stored leads table

A daily job writes metrics and lead membership into tables, and the pages read them.
- **Pros:** long history and fast pages.
- **Cons:** another cron step to operate, derived data that goes stale between runs, a backfill, and drift between the lead table and new reports.

## Rationale

Option 2 fits the forces. Volume is small, so aggregates on each visit are cheap. The 30 day guest purge already bounds the window in which live counts are exact. Computing lead membership on read means a new report or an opt out takes effect at once, with no stored list to keep in step; a stored list is exactly the stale derived data that goes wrong (Option 3). Option 1 moves personal data outside the audit trail just when contact consent matters most.

The three stored additions are things only a person creates (call intent, staff progress, opt out), so they can't be derived. Their deletion follows the account.

Calls I made without asking you, each with its runner up:
- **Read AI spend today from the spend cap's own Upstash keys,** not from `ai_usage`, so the page shows what the cap actually acts on. Runner up: the sum of `ai_usage` for today, which can drift slightly from the cap's counter.
- **Use "stopped after" the last answered question,** not "the next question", because tools branch and the next question isn't fixed. Runner up: a full funnel per question, deferred.
- **List a Prospect only after they accept the new privacy notice** (cross check, applied 2026-12-18). The notice alone doesn't stop staff emailing someone who hasn't seen it yet. People who asked for a call are listed regardless. Runner up: list everyone at once and rely on the opt out.
- **Compare guest figures with the previous period only on the 7 day view,** because the 30 day guest purge empties the older window. Runner up: label them approximate.
- **No audit row for overview views,** since they hold aggregates with no client named. Leads views are audited, because they show personal data. Runner up: audit every overview view, which only adds noise.
