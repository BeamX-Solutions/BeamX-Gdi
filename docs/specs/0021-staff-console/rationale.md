# 0021. Staff console: rationale

## Context

BeamX staff run consultations and answer support questions, and today they have no way to see a client's reports or credits without database access, and credit fixes need the `credits:adjust` script in a terminal. Spec 0002 accepted that guest links and deletions are only log lines with short retention, on the condition that a durable audit table exists before any staff console does. Staff access to client data is a compliance matter under the NDPA, so every view must be accountable.

## Options considered

### Option 1: `/staff` in this app with an env allowlist

Staff pages in the same Next.js app, gated on the server by a list of emails, with a durable audit table.

**Pros**: one deploy; reuses the design system, the report view and the credit ledger write; tiny access model.
**Cons**: cross user queries live in the same codebase as client code; changing staff needs a redeploy.

### Option 2: Better Auth admin plugin with roles

A role column and the plugin's admin endpoints.

**Pros**: roles managed at runtime; ban and impersonation tools.
**Cons**: more surface than a team of a few staff needs, and impersonation is risky for compliance.

### Option 3: A separate staff app

Its own deploy and domain on the same database.

**Pros**: strong isolation.
**Cons**: double the upkeep and duplicated components for a small team.

## Rationale

Option 1 is the smallest thing that gives staff what they asked for (clients, reports, credits) with accountability. An allowlist suits a team of a few people, and the 404 response hides the console from everyone else. Read only views plus one guarded write keep the risk low, and reusing `credits.adjust` keeps one money path. The audit table is built first because spec 0002 made it the condition for this feature.
