# 0023. Send a won lead to Hub: rationale

## Context

Lens (this app) finds new clients: the leads list (spec 0022) shows people who asked for a strategy call or whose report shows a weak business, and staff mark them Contacted, Call booked or Won. Hub (`hub.beamxsolutions.com`, a separate Next.js app on its own Supabase database) is where BeamX runs the work for clients it already has: requests, tasks, invoices, reports. Today a won lead has to be typed into Hub by hand, and the report that won them stays behind in Lens.

The two apps share a team and a look but nothing else. They have different databases (Neon in Frankfurt for Lens, Supabase for Hub), different auth (Better Auth with a `STAFF_EMAILS` list in Lens; Hub's own users table with roles and staff 2FA), and different ORMs (Drizzle in Lens, raw SQL through postgres.js in Hub). Both run on Vercel Hobby, so any work must fit in one request, and Hub's crons run daily only.

The data that would cross is personal (a name, an email, a business name, report scores) and moves from a product the client signed up to into the portal of a company they hired. That needs the client's agreement and a mention in Lens's privacy notice. It must never reach the client as a surprise email.

The team is small (3 to 5 staff, a handful of clients), so whatever connects the apps must be something one person can understand and fix, with no new infrastructure to run.

## Options considered

### Option 1: Shared database access

Lens connects straight to Hub's Postgres with a second connection string and inserts the client itself.

**Pros**:
- No new endpoint in Hub; one insert.
- Lens can read Hub data later without more work.

**Cons**:
- Lens takes on Hub's schema and its rules (internal notes, activity, the `users` check constraints). A Hub schema change silently breaks Lens.
- A Lens bug or leaked secret gets full write access to every Hub table, including the vault and invoices.
- Two apps writing one database with different ORMs and no shared code is the classic route to drift.

### Option 2: Signed server to server request (chosen)

Hub exposes one endpoint that accepts a client, signed with a shared secret (HMAC SHA-256 over the timestamp and raw body). Lens calls it when staff press Send, and records the id Hub returns.

**Pros**:
- One small contract between the apps. Hub keeps every rule about its own data, and Lens knows only the request and the reply.
- The secret proves the sender without a session. Hub already verifies its email webhook this way, so the pattern is familiar there.
- Idempotent by the Lens client id, so retries and double presses are safe with no queue.

**Cons**:
- Two repos change in one feature, and the endpoint is a new public surface on Hub to keep safe.
- A synchronous call: if Hub is down, staff must try again later.

### Option 3: Signed request plus a retry queue

As Option 2, but Lens saves the send and a background job retries until Hub answers.

**Pros**:
- Staff never see a Hub outage; the send lands eventually.

**Cons**:
- Needs a queue or a cron more often than daily, which neither app has on Hobby. That's new infrastructure for a few sends a month.
- A send that lands hours later, after staff moved on, is harder to reason about than a clear "try again".

### Option 4: Export and import by hand

Lens offers a "Copy for Hub" button with the details, and staff paste them into Hub's new client form.

**Pros**:
- No connection, no secret, nothing to secure.

**Cons**:
- Still manual typing in Hub, and no record in either app that the two clients are the same person.
- Doesn't grow into the ecosystem the team wants (calls, reports, sign in).

## Rationale

Option 2 fits the forces best. The apps are deliberately separate (different databases, auth and ORMs), so the link has to be a contract, not shared internals. Option 1 would couple Lens to Hub's schema and hand it write access to Hub's most sensitive tables. One signed endpoint keeps Hub in charge of its own data. Hub already checks signed requests (its email webhook) and protected cron calls, so the team knows the pattern.

Volume is a few sends a month and both apps are on Hobby, so a queue (Option 3) would add a moving part for an outage the user can handle by pressing the button again. Idempotency by `lens_user_id` makes that retry safe. Option 4 avoids security work but leaves the real job (no retyping, a recorded link between the two records) undone, and gives later ecosystem steps nothing to build on.

The engineer's choices shape the rest:
- **A button on Won, not automatic:** a mistaken Won never leaks to Hub.
- **The client record only, with no invite:** no surprise email.
- **Contact details plus a report summary in internal notes:** clients never see the notes in Hub.
- **Link, don't duplicate:** existing Hub clients are matched by email.
- **A `hub_link` table:** the link survives the lead status changing.
- **A staff tick plus a privacy notice sentence:** consent without making every client accept the notice again.
- **One time, one way:** no sync to keep right.
